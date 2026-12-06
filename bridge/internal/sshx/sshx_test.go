package sshx_test

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/pem"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gxxc/ooops/bridge/internal/sshconf"
	"github.com/gxxc/ooops/bridge/internal/sshx"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

type testServer struct {
	listener net.Listener
	config   *ssh.ServerConfig
	addr     string
	signers  []ssh.Signer
	stop     chan struct{}
	once     sync.Once
	ptyMu    sync.Mutex
	ptys     [][4]int
	tcpHops  int32
}

type serverOptions struct {
	password  string
	publicKey ssh.PublicKey
	onShell   func(ssh.Channel)
	allowTCP  bool
}

func startServer(t *testing.T, opts serverOptions) *testServer {
	t.Helper()
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("host key: %v", err)
	}
	signer, err := ssh.NewSignerFromKey(priv)
	if err != nil {
		t.Fatalf("signer: %v", err)
	}
	cfg := &ssh.ServerConfig{}
	if opts.password != "" {
		cfg.PasswordCallback = func(conn ssh.ConnMetadata, password []byte) (*ssh.Permissions, error) {
			if string(password) == opts.password {
				return nil, nil
			}
			return nil, errors.New("bad password")
		}
	}
	if opts.publicKey != nil {
		cfg.PublicKeyCallback = func(conn ssh.ConnMetadata, key ssh.PublicKey) (*ssh.Permissions, error) {
			if string(key.Marshal()) == string(opts.publicKey.Marshal()) {
				return nil, nil
			}
			return nil, errors.New("unknown key")
		}
	}
	cfg.AddHostKey(signer)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	s := &testServer{listener: ln, config: cfg, addr: ln.Addr().String(), signers: []ssh.Signer{signer}, stop: make(chan struct{})}
	go s.serve(opts)
	t.Cleanup(s.Close)
	return s
}

func (s *testServer) serve(opts serverOptions) {
	for {
		conn, err := s.listener.Accept()
		if err != nil {
			return
		}
		go s.handle(conn, opts)
	}
}

func (s *testServer) handle(raw net.Conn, opts serverOptions) {
	conn, chans, reqs, err := ssh.NewServerConn(raw, s.config)
	if err != nil {
		raw.Close()
		return
	}
	defer conn.Close()
	go ssh.DiscardRequests(reqs)
	for newCh := range chans {
		switch newCh.ChannelType() {
		case "session":
			ch, requests, err := newCh.Accept()
			if err != nil {
				continue
			}
			go s.handleSession(ch, requests, opts)
		case "direct-tcpip":
			atomic.AddInt32(&s.tcpHops, 1)
			if !opts.allowTCP {
				_ = newCh.Reject(ssh.Prohibited, "no forwarding")
				continue
			}
			go s.handleDirectTCP(newCh)
		default:
			_ = newCh.Reject(ssh.UnknownChannelType, "unsupported")
		}
	}
}

func (s *testServer) handleSession(ch ssh.Channel, requests <-chan *ssh.Request, opts serverOptions) {
	defer ch.Close()
	ready := make(chan struct{})
	closed := make(chan struct{})
	defer close(closed)
	go func() {
		shell := false
		for {
			select {
			case req, ok := <-requests:
				if !ok {
					return
				}
				s.handleRequest(ch, req, &shell, ready)
				if shell && opts.onShell != nil {
					opts.onShell(ch)
					return
				}
			case <-closed:
				return
			}
		}
	}()
	<-ready
	if opts.onShell == nil {
		_, _ = io.Copy(ch, ch)
		_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{0}))
	}
}

func (s *testServer) handleRequest(ch ssh.Channel, req *ssh.Request, shell *bool, ready chan struct{}) {
	switch req.Type {
	case "pty-req":
		var p struct {
			Term   string
			Cols   uint32
			Rows   uint32
			Width  uint32
			Height uint32
			Modes  string
		}
		if err := ssh.Unmarshal(req.Payload, &p); err == nil {
			s.recordPTY(int(p.Cols), int(p.Rows), int(p.Width), int(p.Height))
		}
		req.Reply(true, nil)
	case "window-change":
		var p struct {
			Cols   uint32
			Rows   uint32
			Width  uint32
			Height uint32
		}
		if err := ssh.Unmarshal(req.Payload, &p); err == nil {
			s.recordPTY(int(p.Cols), int(p.Rows), int(p.Width), int(p.Height))
		}
	case "shell":
		req.Reply(true, nil)
		if !*shell {
			*shell = true
			close(ready)
		}
	default:
		req.Reply(false, nil)
	}
}

func (s *testServer) recordPTY(cols, rows, width, height int) {
	s.ptyMu.Lock()
	defer s.ptyMu.Unlock()
	s.ptys = append(s.ptys, [4]int{cols, rows, width, height})
}

func (s *testServer) handleDirectTCP(newCh ssh.NewChannel) {
	var payload struct {
		DestAddr string
		DestPort uint32
		OrigAddr string
		OrigPort uint32
	}
	if err := ssh.Unmarshal(newCh.ExtraData(), &payload); err != nil {
		_ = newCh.Reject(ssh.ConnectionFailed, "bad payload")
		return
	}
	target := net.JoinHostPort(payload.DestAddr, itoa(int(payload.DestPort)))
	conn, err := net.DialTimeout("tcp", target, 3*time.Second)
	if err != nil {
		_ = newCh.Reject(ssh.ConnectionFailed, err.Error())
		return
	}
	ch, requests, err := newCh.Accept()
	if err != nil {
		conn.Close()
		return
	}
	go ssh.DiscardRequests(requests)
	go func() { _, _ = io.Copy(conn, ch); conn.Close() }()
	_, _ = io.Copy(ch, conn)
	_ = ch.Close()
}

func (s *testServer) Close() {
	s.once.Do(func() {
		close(s.stop)
		_ = s.listener.Close()
	})
}

func (s *testServer) recordedPTYs() [][4]int {
	s.ptyMu.Lock()
	defer s.ptyMu.Unlock()
	out := make([][4]int, len(s.ptys))
	copy(out, s.ptys)
	return out
}

func itoa(n int) string {
	return strconv.Itoa(n)
}

func writeKey(t *testing.T, dir string, key ed25519.PrivateKey) string {
	t.Helper()
	block, err := ssh.MarshalPrivateKey(key, "")
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}
	path := filepath.Join(dir, "id_ed25519")
	if err := os.WriteFile(path, pem.EncodeToMemory(block), 0o600); err != nil {
		t.Fatalf("write key: %v", err)
	}
	return path
}

func splitAddr(t *testing.T, addr string) (string, int) {
	t.Helper()
	host, portStr, err := net.SplitHostPort(addr)
	if err != nil {
		t.Fatalf("split: %v", err)
	}
	var port int
	for _, r := range portStr {
		port = port*10 + int(r-'0')
	}
	return host, port
}

func TestDialWithPasswordRequestsPTYAndShell(t *testing.T) {
	srv := startServer(t, serverOptions{password: "hunter2"})
	host, port := splitAddr(t, srv.addr)
	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	sess, err := d.Dial(context.Background(), sshx.Target{HostName: host, Port: port, User: "root", Password: "hunter2"})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer sess.Close()
	if err := sess.Resize(100, 30); err != nil {
		t.Fatalf("resize: %v", err)
	}
	if _, err := sess.Stdin().Write([]byte("hello\n")); err != nil {
		t.Fatalf("write: %v", err)
	}
	buf := make([]byte, 6)
	_, _ = io.ReadFull(sess.Stdout(), buf)
	if string(buf) != "hello\n" {
		t.Errorf("echo = %q", buf)
	}
	ptys := srv.recordedPTYs()
	if len(ptys) < 2 {
		t.Errorf("pty records = %v, want initial pty + resize", ptys)
	}
}

func TestDialWithPrivateKey(t *testing.T) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	pubKey, err := ssh.NewPublicKey(pub)
	if err != nil {
		t.Fatalf("pub: %v", err)
	}
	srv := startServer(t, serverOptions{publicKey: pubKey})
	dir := t.TempDir()
	keyPath := writeKey(t, dir, priv)
	host, port := splitAddr(t, srv.addr)

	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	sess, err := d.Dial(context.Background(), sshx.Target{HostName: host, Port: port, User: "root", IdentityFiles: []string{keyPath}})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	_ = sess.Close()
}

func TestDialRejectsBadPassword(t *testing.T) {
	srv := startServer(t, serverOptions{password: "correct"})
	host, port := splitAddr(t, srv.addr)
	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	_, err := d.Dial(context.Background(), sshx.Target{HostName: host, Port: port, User: "root", Password: "wrong"})
	if err == nil {
		t.Fatal("dial succeeded with wrong password")
	}
}

func TestDialRequiresCredentials(t *testing.T) {
	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	_, err := d.Dial(context.Background(), sshx.Target{HostName: "127.0.0.1", Port: 1, User: "root"})
	if err == nil {
		t.Fatal("dial without credentials succeeded")
	}
}

func TestDialThroughProxyJump(t *testing.T) {
	target := startServer(t, serverOptions{password: "target-pw"})
	bastion := startServer(t, serverOptions{password: "jump-pw", allowTCP: true})
	tHost, tPort := splitAddr(t, target.addr)
	bHost, bPort := splitAddr(t, bastion.addr)

	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	sess, err := d.Dial(context.Background(), sshx.Target{
		HostName: tHost,
		Port:     tPort,
		User:     "root",
		Password: "target-pw",
		Jumps: []sshconf.Hop{{
			Alias:    "bastion",
			HostName: bHost,
			Port:     bPort,
			User:     "root",
			Password: "jump-pw",
		}},
	})
	if err != nil {
		t.Fatalf("dial via jump: %v", err)
	}
	_ = sess.Close()
	if got := atomic.LoadInt32(&bastion.tcpHops); got != 1 {
		t.Errorf("bastion direct-tcpip channels = %d, want 1", got)
	}
}

func TestKnownHostsMismatchRejected(t *testing.T) {
	srv := startServer(t, serverOptions{password: "pw"})
	dir := t.TempDir()
	knownPath := filepath.Join(dir, "known_hosts")
	host, port := splitAddr(t, srv.addr)

	otherPub, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	other, err := ssh.NewPublicKey(otherPub)
	if err != nil {
		t.Fatalf("pub: %v", err)
	}
	line := knownhosts.Line([]string{net.JoinHostPort(host, itoa(port))}, other) + "\n"
	if err := os.WriteFile(knownPath, []byte(line), 0o600); err != nil {
		t.Fatalf("known_hosts: %v", err)
	}
	cb, err := knownhosts.New(knownPath)
	if err != nil {
		t.Fatalf("knownhosts.New: %v", err)
	}
	d := &sshx.SSHDialer{HostKeyCallback: cb}
	if _, err := d.Dial(context.Background(), sshx.Target{HostName: host, Port: port, User: "root", Password: "pw"}); err == nil {
		t.Fatal("dial accepted mismatched host key")
	}
}

func TestContextCancellationAbortsDial(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()
	host, port := splitAddr(t, ln.Addr().String())
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()

	d := &sshx.SSHDialer{HostKeyCallback: ssh.InsecureIgnoreHostKey()}
	start := time.Now()
	_, err = d.Dial(ctx, sshx.Target{HostName: host, Port: port, User: "root", Password: "pw"})
	if err == nil {
		t.Fatal("dial to silent listener succeeded")
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Errorf("dial took %v, cancellation ignored", elapsed)
	}
}
