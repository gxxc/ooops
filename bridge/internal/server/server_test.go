package server_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/gxxc/ooops/bridge/internal/auth"
	"github.com/gxxc/ooops/bridge/internal/hosts"
	"github.com/gxxc/ooops/bridge/internal/server"
	"github.com/gxxc/ooops/bridge/internal/sshx"
)

type fakeSession struct {
	in       *io.PipeWriter
	out      *io.PipeReader
	mu       sync.Mutex
	resizes  [][2]int
	closed   bool
	exitCode int
}

func newFakeSession() *fakeSession {
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	go func() {
		buf := make([]byte, 4096)
		for {
			n, err := inR.Read(buf)
			if n > 0 {
				_, _ = outW.Write(buf[:n])
			}
			if err != nil {
				_ = outW.Close()
				return
			}
		}
	}()
	return &fakeSession{in: inW, out: outR}
}

func (f *fakeSession) Stdin() io.Writer  { return f.in }
func (f *fakeSession) Stdout() io.Reader { return f.out }

func (f *fakeSession) Resize(cols, rows int) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.resizes = append(f.resizes, [2]int{cols, rows})
	return nil
}

func (f *fakeSession) Close() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.closed {
		f.closed = true
		_ = f.in.Close()
	}
	return nil
}

func (f *fakeSession) Wait() error {
	<-time.After(10 * time.Millisecond)
	if f.exitCode != 0 {
		return exitError(f.exitCode)
	}
	return nil
}

type exitError int

func (e exitError) Error() string   { return "exit" }
func (e exitError) ExitStatus() int { return int(e) }

type fakeDialer struct {
	session *fakeSession
	err     error
	mu      sync.Mutex
	target  sshx.Target
}

func (d *fakeDialer) Dial(ctx context.Context, target sshx.Target) (sshx.Session, error) {
	d.mu.Lock()
	d.target = target
	d.mu.Unlock()
	if d.err != nil {
		return nil, d.err
	}
	return d.session, nil
}

func (d *fakeDialer) lastTarget() sshx.Target {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.target
}

type fakeHosts struct {
	summaries []hosts.Summary
	targets   map[string]sshx.Target
}

func (f *fakeHosts) List() []hosts.Summary { return f.summaries }

func (f *fakeHosts) Resolve(id string) (sshx.Target, error) {
	target, ok := f.targets[id]
	if !ok {
		return sshx.Target{}, errUnknownHost
	}
	return target, nil
}

type errUnknown struct{}

func (errUnknown) Error() string { return "unknown host" }

var errUnknownHost = errUnknown{}

func newServer(t *testing.T, dialer sshx.Dialer, hostSet *fakeHosts) (*httptest.Server, *server.Server) {
	t.Helper()
	a, err := auth.New("", nil)
	if err != nil {
		t.Fatalf("auth: %v", err)
	}
	srv, err := server.New(server.Options{
		Version: "test-1.0",
		Auth:    a,
		Hosts:   hostSet,
		Dialer:  dialer,
	})
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	ts := httptest.NewServer(srv)
	t.Cleanup(ts.Close)
	return ts, srv
}

func tokenOf(t *testing.T, s *server.Server) string {
	t.Helper()
	return s.Token()
}

func TestHealthzRequiresToken(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	resp, err := http.Get(ts.URL + "/healthz")
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", resp.StatusCode)
	}
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/healthz", nil)
	req.Header.Set("Authorization", "Bearer "+tokenOf(t, srv))
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	var body map[string]string
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body["status"] != "ok" || body["version"] != "test-1.0" {
		t.Errorf("body = %v", body)
	}
}

func TestHostsEndpointReturnsSanitizedSummaries(t *testing.T) {
	set := &fakeHosts{summaries: []hosts.Summary{{
		ID:          "lab",
		Name:        "Lab",
		Host:        "10.0.0.5",
		User:        "root",
		Port:        22,
		Auth:        "publickey",
		HasKey:      true,
		HasPassword: false,
		Jumps:       []string{},
	}}}
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, set)
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/api/hosts", nil)
	req.Header.Set("Authorization", "Bearer "+tokenOf(t, srv))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", resp.StatusCode)
	}
	raw, _ := io.ReadAll(resp.Body)
	text := string(raw)
	for _, leak := range []string{"identityFile", "privateKey", "secret-value", "BEGIN OPENSSH"} {
		if strings.Contains(strings.ToLower(text), strings.ToLower(leak)) {
			t.Errorf("response leaks %q: %s", leak, text)
		}
	}
	var body struct {
		Hosts []map[string]any `json:"hosts"`
	}
	if err := json.Unmarshal(raw, &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(body.Hosts) != 1 || body.Hosts[0]["id"] != "lab" || body.Hosts[0]["hasKey"] != true {
		t.Errorf("body = %+v", body)
	}
}

func TestWebSocketRejectsBadToken(t *testing.T) {
	ts, _ := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=lab&token=nope"
	conn, resp, err := websocket.Dial(context.Background(), url, nil)
	if err == nil {
		conn.Close(websocket.StatusNormalClosure, "")
	}
	if resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("status = %v, err = %v, want 401", resp, err)
	}
}

func TestWebSocketRejectsForeignOrigin(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=lab&token=" + tokenOf(t, srv)
	conn, resp, err := websocket.Dial(context.Background(), url, &websocket.DialOptions{
		HTTPHeader: http.Header{"Origin": []string{"https://evil.example.com"}},
	})
	if err == nil {
		conn.Close(websocket.StatusNormalClosure, "")
	}
	if resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %v, err = %v, want 403", resp, err)
	}
}

func TestWebSocketUnknownHost(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=missing&token=" + tokenOf(t, srv)
	conn, _, err := websocket.Dial(context.Background(), url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close(websocket.StatusNormalClosure, "")
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	typ, data, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if typ != websocket.MessageText {
		t.Errorf("frame type = %v, want text", typ)
	}
	var msg map[string]any
	if err := json.Unmarshal(data, &msg); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if msg["type"] != "error" {
		t.Errorf("msg = %v, want error", msg)
	}
}

func TestWebSocketPingPongUsesTextFrame(t *testing.T) {
	sess := newFakeSession()
	set := &fakeHosts{targets: map[string]sshx.Target{"lab": {ID: "lab", HostName: "h", Port: 22, User: "root"}}}
	ts, srv := newServer(t, &fakeDialer{session: sess}, set)
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=lab&token=" + tokenOf(t, srv)
	conn, _, err := websocket.Dial(context.Background(), url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close(websocket.StatusNormalClosure, "")
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if _, _, err := conn.Read(ctx); err != nil {
		t.Fatalf("read ready: %v", err)
	}
	ping, _ := json.Marshal(map[string]string{"type": "ping"})
	if err := conn.Write(ctx, websocket.MessageText, ping); err != nil {
		t.Fatalf("write ping: %v", err)
	}
	typ, data, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read pong: %v", err)
	}
	if typ != websocket.MessageText {
		t.Errorf("frame type = %v, want text", typ)
	}
	var msg map[string]any
	if err := json.Unmarshal(data, &msg); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if msg["type"] != "pong" {
		t.Errorf("msg = %v, want pong", msg)
	}
}

func TestWebSocketTerminalStreamsAndResizes(t *testing.T) {
	sess := newFakeSession()
	set := &fakeHosts{
		summaries: []hosts.Summary{{ID: "lab", Host: "10.0.0.5", User: "root", Port: 22}},
		targets:   map[string]sshx.Target{"lab": {ID: "lab", HostName: "10.0.0.5", Port: 22, User: "root"}},
	}
	dialer := &fakeDialer{session: sess}
	ts, srv := newServer(t, dialer, set)
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=lab&token=" + tokenOf(t, srv) + "&cols=120&rows=30"
	conn, _, err := websocket.Dial(context.Background(), url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close(websocket.StatusNormalClosure, "")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if _, _, err := conn.Read(ctx); err != nil {
		t.Fatalf("read ready: %v", err)
	}
	if got := dialer.lastTarget(); got.ID != "lab" || got.HostName != "10.0.0.5" {
		t.Errorf("dial target = %+v", got)
	}
	sess.mu.Lock()
	if len(sess.resizes) == 0 || sess.resizes[0] != [2]int{120, 30} {
		t.Errorf("initial resizes = %v", sess.resizes)
	}
	sess.mu.Unlock()

	resizeMsg, _ := json.Marshal(map[string]any{"type": "resize", "cols": 100, "rows": 40})
	if err := conn.Write(ctx, websocket.MessageText, resizeMsg); err != nil {
		t.Fatalf("write resize: %v", err)
	}
	if err := conn.Write(ctx, websocket.MessageBinary, []byte("kubectl get pods\n")); err != nil {
		t.Fatalf("write input: %v", err)
	}
	_, out, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read output: %v", err)
	}
	if string(out) != "kubectl get pods\n" {
		t.Errorf("output = %q", out)
	}
	if err := conn.Write(ctx, websocket.MessageBinary, []byte{3}); err != nil {
		t.Fatalf("write ctrl-c: %v", err)
	}
	_, ctrl, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read ctrl-c: %v", err)
	}
	if len(ctrl) != 1 || ctrl[0] != 3 {
		t.Errorf("ctrl-c echo = %v", ctrl)
	}

	deadline := time.Now().Add(2 * time.Second)
	for {
		sess.mu.Lock()
		last := [2]int{}
		if len(sess.resizes) > 0 {
			last = sess.resizes[len(sess.resizes)-1]
		}
		sess.mu.Unlock()
		if last == [2]int{100, 40} {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("resize not forwarded, last = %v", last)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestWebSocketSendsExitMessage(t *testing.T) {
	sess := newFakeSession()
	sess.exitCode = 7
	set := &fakeHosts{targets: map[string]sshx.Target{"lab": {ID: "lab", HostName: "h", Port: 22, User: "root"}}}
	ts, srv := newServer(t, &fakeDialer{session: sess}, set)
	url := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws/terminal?host=lab&token=" + tokenOf(t, srv)
	conn, _, err := websocket.Dial(context.Background(), url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close(websocket.StatusNormalClosure, "")
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			t.Fatalf("read exit: %v", err)
		}
		var msg struct {
			Type string `json:"type"`
			Code int    `json:"code"`
		}
		if json.Unmarshal(data, &msg) == nil && msg.Type == "exit" {
			if msg.Code != 7 {
				t.Errorf("exit code = %d, want 7", msg.Code)
			}
			return
		}
	}
}

func TestValidateAddrOnlyLoopback(t *testing.T) {
	for _, addr := range []string{"127.0.0.1:8787", "localhost:8787", "[::1]:8787"} {
		if err := server.ValidateAddr(addr); err != nil {
			t.Errorf("ValidateAddr(%q) = %v", addr, err)
		}
	}
	for _, addr := range []string{"0.0.0.0:8787", ":8787", "192.168.1.5:8787"} {
		if err := server.ValidateAddr(addr); err == nil {
			t.Errorf("ValidateAddr(%q) accepted non-loopback", addr)
		}
	}
}

func TestOptionsRequireDependencies(t *testing.T) {
	if _, err := server.New(server.Options{}); err == nil {
		t.Error("New accepted empty options")
	}
}

func TestHealthzJSONContentType(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/healthz", nil)
	req.Header.Set("Authorization", "Bearer "+tokenOf(t, srv))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("content-type = %q", ct)
	}
}

const testOrigin = "http://localhost:5173"

func TestCORSPreflightAllowsTokenless(t *testing.T) {
	ts, _ := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodOptions, ts.URL+"/healthz", nil)
	req.Header.Set("Origin", testOrigin)
	req.Header.Set("Access-Control-Request-Method", "GET")
	req.Header.Set("Access-Control-Request-Headers", "Authorization")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("options: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		t.Fatalf("status = %d, want 2xx", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != testOrigin {
		t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, testOrigin)
	}
	if got := resp.Header.Get("Access-Control-Allow-Headers"); !strings.Contains(got, "Authorization") {
		t.Errorf("Access-Control-Allow-Headers = %q", got)
	}
	if got := resp.Header.Get("Access-Control-Allow-Methods"); !strings.Contains(got, "GET") || !strings.Contains(got, "OPTIONS") {
		t.Errorf("Access-Control-Allow-Methods = %q", got)
	}
	if got := resp.Header.Values("Vary"); len(got) == 0 || !strings.Contains(strings.Join(got, ","), "Origin") {
		t.Errorf("Vary = %v", got)
	}
}

func TestCORSHeadersOnAuthorizedHealthz(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/healthz", nil)
	req.Header.Set("Origin", testOrigin)
	req.Header.Set("Authorization", "Bearer "+tokenOf(t, srv))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != testOrigin {
		t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, testOrigin)
	}
}

func TestCORSRejectsForeignOriginWithoutEcho(t *testing.T) {
	ts, srv := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/healthz", nil)
	req.Header.Set("Origin", "https://evil.example.com")
	req.Header.Set("Authorization", "Bearer "+tokenOf(t, srv))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Errorf("Access-Control-Allow-Origin = %q, want empty", got)
	}
}

func TestPingAllowsTokenlessProbe(t *testing.T) {
	ts, _ := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/api/ping", nil)
	req.Header.Set("Origin", testOrigin)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != testOrigin {
		t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, testOrigin)
	}
	var body map[string]string
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body["status"] != "ok" {
		t.Errorf("body = %v", body)
	}
}

func TestPingRejectsForeignOrigin(t *testing.T) {
	ts, _ := newServer(t, &fakeDialer{session: newFakeSession()}, &fakeHosts{})
	req, _ := http.NewRequest(http.MethodGet, ts.URL+"/api/ping", nil)
	req.Header.Set("Origin", "https://evil.example.com")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", resp.StatusCode)
	}
}
