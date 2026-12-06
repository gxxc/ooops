package term

import (
	"context"
	"errors"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/gxxc/ooops/bridge/internal/sshx"
)

type fakeSession struct {
	stdin   *io.PipeWriter
	stdout  *io.PipeReader
	mu      sync.Mutex
	resizes [][2]int
	closed  bool
	exit    error
}

func newFakeSession() *fakeSession {
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	go func() {
		buf := make([]byte, 1024)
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
	return &fakeSession{stdin: inW, stdout: outR}
}

func (f *fakeSession) Stdin() io.Writer { return f.stdin }
func (f *fakeSession) Stdout() io.Reader { return f.stdout }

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
		f.stdin.Close()
	}
	return nil
}

func (f *fakeSession) Wait() error { return f.exit }

func (f *fakeSession) lastResize() (int, int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.resizes) == 0 {
		return 0, 0
	}
	last := f.resizes[len(f.resizes)-1]
	return last[0], last[1]
}

type fakeDialer struct {
	session *fakeSession
	err     error
	target  sshx.Target
}

func (d *fakeDialer) Dial(ctx context.Context, target sshx.Target) (sshx.Session, error) {
	d.target = target
	if d.err != nil {
		return nil, d.err
	}
	return d.session, nil
}

type recorder struct {
	mu     sync.Mutex
	out    []byte
	exit   int
	exited bool
	failOn error
}

func (r *recorder) Output(p []byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.failOn != nil {
		return r.failOn
	}
	r.out = append(r.out, p...)
	return nil
}

func (r *recorder) Exit(code int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.exit = code
	r.exited = true
}

func (r *recorder) snapshot() (string, int, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return string(r.out), r.exit, r.exited
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not met before timeout")
}

func TestStartRequestsInitialSizeAndStreamsOutput(t *testing.T) {
	sess := newFakeSession()
	rec := &recorder{}
	tm, err := Start(context.Background(), &fakeDialer{session: sess}, sshx.Target{ID: "lab", HostName: "10.0.0.1", Port: 22, User: "root"}, Size{Cols: 132, Rows: 43}, rec)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	defer tm.Close()

	if cols, rows := sess.lastResize(); cols != 132 || rows != 43 {
		t.Errorf("initial resize = %dx%d, want 132x43", cols, rows)
	}
	if _, err := tm.Write([]byte("ls\n")); err != nil {
		t.Fatalf("write: %v", err)
	}
	waitFor(t, func() bool {
		out, _, _ := rec.snapshot()
		return out == "ls\n"
	})
}

func TestResizeValidatesBounds(t *testing.T) {
	sess := newFakeSession()
	tm, err := Start(context.Background(), &fakeDialer{session: sess}, sshx.Target{}, Size{Cols: 80, Rows: 24}, &recorder{})
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	defer tm.Close()

	if err := tm.Resize(120, 40); err != nil {
		t.Fatalf("resize: %v", err)
	}
	if cols, rows := sess.lastResize(); cols != 120 || rows != 40 {
		t.Errorf("resize = %dx%d, want 120x40", cols, rows)
	}
	for _, bad := range []Size{{Cols: 0, Rows: 24}, {Cols: 80, Rows: 0}, {Cols: -1, Rows: 24}, {Cols: 80, Rows: 5000}} {
		if err := tm.Resize(int(bad.Cols), int(bad.Rows)); err == nil {
			t.Errorf("resize %+v accepted", bad)
		}
	}
}

func TestCloseEmitsExitCode(t *testing.T) {
	sess := newFakeSession()
	sess.exit = &exitErr{code: 3}
	rec := &recorder{}
	tm, err := Start(context.Background(), &fakeDialer{session: sess}, sshx.Target{}, Size{Cols: 80, Rows: 24}, rec)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	if err := tm.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	waitFor(t, func() bool {
		_, code, exited := rec.snapshot()
		return exited && code == 3
	})
}

func TestOutputFailureStopsPump(t *testing.T) {
	sess := newFakeSession()
	rec := &recorder{failOn: errors.New("sink closed")}
	tm, err := Start(context.Background(), &fakeDialer{session: sess}, sshx.Target{}, Size{Cols: 80, Rows: 24}, rec)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	if _, err := tm.Write([]byte("x")); err != nil {
		t.Fatalf("write: %v", err)
	}
	waitFor(t, func() bool {
		sess.mu.Lock()
		defer sess.mu.Unlock()
		return sess.closed
	})
	_ = tm.Close()
}

func TestDialErrorSurfaces(t *testing.T) {
	_, err := Start(context.Background(), &fakeDialer{err: errors.New("connection refused")}, sshx.Target{}, Size{Cols: 80, Rows: 24}, &recorder{})
	if err == nil {
		t.Fatal("start succeeded on dial error")
	}
}

func TestDefaultSizeApplied(t *testing.T) {
	sess := newFakeSession()
	tm, err := Start(context.Background(), &fakeDialer{session: sess}, sshx.Target{}, Size{}, &recorder{})
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	defer tm.Close()
	if cols, rows := sess.lastResize(); cols != DefaultCols || rows != DefaultRows {
		t.Errorf("default resize = %dx%d, want %dx%d", cols, rows, DefaultCols, DefaultRows)
	}
}

type exitErr struct{ code int }

func (e *exitErr) Error() string   { return "exit" }
func (e *exitErr) ExitStatus() int { return e.code }
