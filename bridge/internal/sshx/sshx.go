package sshx

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gxxc/ooops/bridge/internal/sshconf"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

const DefaultUser = "root"

type Target struct {
	ID            string
	HostName      string
	Port          int
	User          string
	Password      string
	IdentityFiles []string
	Auth          string
	Jumps         []sshconf.Hop
}

func (t Target) address() string {
	port := t.Port
	if port == 0 {
		port = sshconf.DefaultPort
	}
	return net.JoinHostPort(t.HostName, fmt.Sprintf("%d", port))
}

func (t Target) user() string {
	if t.User == "" {
		return DefaultUser
	}
	return t.User
}

type Session interface {
	Stdin() io.Writer
	Stdout() io.Reader
	Resize(cols, rows int) error
	Close() error
	Wait() error
}

type Dialer interface {
	Dial(ctx context.Context, target Target) (Session, error)
}

type SSHDialer struct {
	HostKeyCallback ssh.HostKeyCallback
	Timeout         time.Duration
}

func (d *SSHDialer) Dial(ctx context.Context, target Target) (Session, error) {
	if target.HostName == "" {
		return nil, errors.New("sshx: target host is empty")
	}
	timeout := d.Timeout
	if timeout == 0 {
		timeout = 20 * time.Second
	}
	cb, err := d.hostKeyCallback()
	if err != nil {
		return nil, err
	}
	client, err := d.dialChain(ctx, target, cb, timeout)
	if err != nil {
		return nil, err
	}
	sess, err := client.NewSession()
	if err != nil {
		client.Close()
		return nil, fmt.Errorf("sshx: open session: %w", err)
	}
	modes := ssh.TerminalModes{
		ssh.ECHO:          1,
		ssh.TTY_OP_ISPEED: 14400,
		ssh.TTY_OP_OSPEED: 14400,
	}
	if err := sess.RequestPty("xterm-256color", 24, 80, modes); err != nil {
		sess.Close()
		client.Close()
		return nil, fmt.Errorf("sshx: request pty: %w", err)
	}
	stdin, err := sess.StdinPipe()
	if err != nil {
		sess.Close()
		client.Close()
		return nil, fmt.Errorf("sshx: stdin pipe: %w", err)
	}
	stdout, err := sess.StdoutPipe()
	if err != nil {
		sess.Close()
		client.Close()
		return nil, fmt.Errorf("sshx: stdout pipe: %w", err)
	}
	if err := sess.Shell(); err != nil {
		sess.Close()
		client.Close()
		return nil, fmt.Errorf("sshx: start shell: %w", err)
	}
	return &session{client: client, sess: sess, stdin: stdin, stdout: stdout}, nil
}

func (d *SSHDialer) dialChain(ctx context.Context, target Target, cb ssh.HostKeyCallback, timeout time.Duration) (*ssh.Client, error) {
	var client *ssh.Client
	hops := d.hopsFor(target.Jumps)
	for _, hop := range hops {
		next, err := d.connect(ctx, hopAddress(hop), hop.User, hop.IdentityFiles, hop.Password, cb, timeout, client)
		if err != nil {
			if client != nil {
				client.Close()
			}
			return nil, err
		}
		client = next
	}
	final, err := d.connect(ctx, target.address(), target.user(), target.IdentityFiles, target.Password, cb, timeout, client)
	if err != nil {
		if client != nil {
			client.Close()
		}
		return nil, err
	}
	return final, nil
}

func (d *SSHDialer) hopsFor(jumps []sshconf.Hop) []sshconf.Hop {
	out := make([]sshconf.Hop, 0, len(jumps))
	for _, hop := range jumps {
		if hop.Port == 0 {
			hop.Port = sshconf.DefaultPort
		}
		out = append(out, hop)
	}
	return out
}

func hopAddress(hop sshconf.Hop) string {
	port := hop.Port
	if port == 0 {
		port = sshconf.DefaultPort
	}
	return net.JoinHostPort(hop.HostName, fmt.Sprintf("%d", port))
}

func (d *SSHDialer) connect(ctx context.Context, addr, user string, keys []string, password string, cb ssh.HostKeyCallback, timeout time.Duration, bastion *ssh.Client) (*ssh.Client, error) {
	auths, err := d.authMethods(keys, password)
	if err != nil {
		return nil, err
	}
	if len(auths) == 0 {
		return nil, fmt.Errorf("sshx: no usable credentials for %s@%s (add identityFile, password or ssh-agent)", user, addr)
	}
	if user == "" {
		user = DefaultUser
	}
	cfg := &ssh.ClientConfig{
		User:            user,
		Auth:            auths,
		HostKeyCallback: cb,
		Timeout:         timeout,
	}
	if bastion != nil {
		conn, err := bastion.Dial("tcp", addr)
		if err != nil {
			return nil, fmt.Errorf("sshx: dial %s via jump: %w", addr, err)
		}
		return d.handshake(conn, addr, cfg, timeout, ctx)
	}
	dialer := net.Dialer{Timeout: timeout}
	conn, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("sshx: dial %s: %w", addr, err)
	}
	return d.handshake(conn, addr, cfg, timeout, ctx)
}

func (d *SSHDialer) handshake(conn net.Conn, addr string, cfg *ssh.ClientConfig, timeout time.Duration, ctx context.Context) (*ssh.Client, error) {
	type result struct {
		client *ssh.Client
		err    error
	}
	done := make(chan result, 1)
	go func() {
		c, chans, reqs, err := ssh.NewClientConn(conn, addr, cfg)
		if err != nil {
			done <- result{err: err}
			return
		}
		done <- result{client: ssh.NewClient(c, chans, reqs)}
	}()
	select {
	case <-ctx.Done():
		_ = conn.Close()
		res := <-done
		if res.client != nil {
			res.client.Close()
		}
		return nil, ctx.Err()
	case res := <-done:
		if res.err != nil {
			_ = conn.Close()
			return nil, fmt.Errorf("sshx: handshake %s: %w", addr, res.err)
		}
		return res.client, nil
	}
}

func (d *SSHDialer) authMethods(keys []string, password string) ([]ssh.AuthMethod, error) {
	var methods []ssh.AuthMethod
	var signers []ssh.Signer
	var firstErr error
	for _, path := range expandKeyPaths(keys) {
		data, err := os.ReadFile(path)
		if err != nil {
			if firstErr == nil && !errors.Is(err, os.ErrNotExist) {
				firstErr = fmt.Errorf("sshx: read key %s: %w", path, err)
			}
			continue
		}
		signer, err := ssh.ParsePrivateKey(data)
		if err != nil {
			var passErr *ssh.PassphraseMissingError
			if errors.As(err, &passErr) {
				if firstErr == nil {
					firstErr = fmt.Errorf("sshx: key %s is passphrase-protected, load it via ssh-agent", path)
				}
				continue
			}
			if firstErr == nil {
				firstErr = fmt.Errorf("sshx: parse key %s: %w", path, err)
			}
			continue
		}
		signers = append(signers, signer)
	}
	if len(signers) == 0 {
		if agentSigners, err := agentSigners(); err == nil {
			signers = append(signers, agentSigners...)
		}
	}
	if len(signers) > 0 {
		methods = append(methods, ssh.PublicKeys(signers...))
	}
	if password != "" {
		methods = append(methods, ssh.Password(password))
	}
	if len(methods) == 0 && firstErr != nil {
		return nil, firstErr
	}
	return methods, nil
}

func expandKeyPaths(keys []string) []string {
	out := make([]string, 0, len(keys))
	seen := map[string]bool{}
	for _, path := range keys {
		path = strings.TrimSpace(path)
		if path == "" {
			continue
		}
		if strings.HasPrefix(path, "~") {
			home, err := os.UserHomeDir()
			if err == nil {
				rest := strings.TrimPrefix(strings.TrimPrefix(path, "~"), "/")
				path = filepath.Join(home, filepath.FromSlash(rest))
			}
		}
		if !seen[path] {
			seen[path] = true
			out = append(out, path)
		}
	}
	return out
}

func (d *SSHDialer) hostKeyCallback() (ssh.HostKeyCallback, error) {
	if d.HostKeyCallback != nil {
		return d.HostKeyCallback, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, err
	}
	path := filepath.Join(home, ".ssh", "known_hosts")
	if _, err := os.Stat(path); err != nil {
		return ssh.InsecureIgnoreHostKey(), nil
	}
	cb, err := knownhosts.New(path)
	if err != nil {
		return nil, fmt.Errorf("sshx: load known_hosts: %w", err)
	}
	return cb, nil
}

type session struct {
	client   *ssh.Client
	sess     *ssh.Session
	stdin    io.WriteCloser
	stdout   io.Reader
	closeMu  sync.Once
	closeErr error
}

func (s *session) Stdin() io.Writer  { return s.stdin }
func (s *session) Stdout() io.Reader { return s.stdout }

func (s *session) Resize(cols, rows int) error {
	if cols <= 0 || rows <= 0 {
		return errors.New("sshx: invalid terminal size")
	}
	return s.sess.WindowChange(rows, cols)
}

func (s *session) Close() error {
	s.closeMu.Do(func() {
		_ = s.stdin.Close()
		s.closeErr = s.sess.Close()
		_ = s.client.Close()
	})
	return s.closeErr
}

func (s *session) Wait() error {
	return s.sess.Wait()
}
