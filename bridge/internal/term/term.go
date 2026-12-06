package term

import (
	"context"
	"errors"
	"fmt"
	"io"
	"sync"
	"sync/atomic"

	"github.com/gxxc/ooops/bridge/internal/sshx"
)

const (
	DefaultCols = 80
	DefaultRows = 24
	MaxCols     = 1000
	MaxRows     = 1000
	MinCols     = 1
	MinRows     = 1
)

type Size struct {
	Cols int
	Rows int
}

func (s Size) normalized() Size {
	out := s
	if out.Cols <= 0 {
		out.Cols = DefaultCols
	}
	if out.Rows <= 0 {
		out.Rows = DefaultRows
	}
	return out
}

func (s Size) valid() bool {
	return s.Cols >= MinCols && s.Cols <= MaxCols && s.Rows >= MinRows && s.Rows <= MaxRows
}

type Output interface {
	Output(p []byte) error
	Exit(code int)
}

type Terminal struct {
	session sshx.Session
	out     Output
	done    chan struct{}
	once    sync.Once
	closed  atomic.Bool
}

func Start(ctx context.Context, dialer sshx.Dialer, target sshx.Target, size Size, out Output) (*Terminal, error) {
	if dialer == nil {
		return nil, errors.New("term: nil dialer")
	}
	if out == nil {
		return nil, errors.New("term: nil output")
	}
	size = size.normalized()
	session, err := dialer.Dial(ctx, target)
	if err != nil {
		return nil, err
	}
	if err := session.Resize(size.Cols, size.Rows); err != nil {
		_ = session.Close()
		return nil, fmt.Errorf("term: initial resize: %w", err)
	}
	t := &Terminal{session: session, out: out, done: make(chan struct{})}
	go t.pump()
	go t.reap()
	return t, nil
}

func (t *Terminal) pump() {
	buf := make([]byte, 32*1024)
	for {
		n, err := t.session.Stdout().Read(buf)
		if n > 0 {
			if outErr := t.out.Output(buf[:n]); outErr != nil {
				_ = t.Close()
				return
			}
		}
		if err != nil {
			if !errors.Is(err, io.EOF) {
				return
			}
			return
		}
	}
}

func (t *Terminal) reap() {
	err := t.session.Wait()
	code := exitCode(err)
	t.once.Do(func() {
		close(t.done)
		t.out.Exit(code)
	})
}

func (t *Terminal) Write(p []byte) (int, error) {
	if t.closed.Load() {
		return 0, errors.New("term: session closed")
	}
	return t.session.Stdin().Write(p)
}

func (t *Terminal) Resize(cols, rows int) error {
	size := Size{Cols: cols, Rows: rows}
	if !size.valid() {
		return fmt.Errorf("term: invalid size %dx%d", cols, rows)
	}
	return t.session.Resize(cols, rows)
}

func (t *Terminal) Close() error {
	if t.closed.Swap(true) {
		return nil
	}
	err := t.session.Close()
	<-t.done
	return err
}

func exitCode(err error) int {
	if err == nil {
		return 0
	}
	var exit interface{ ExitStatus() int }
	if errors.As(err, &exit) {
		return exit.ExitStatus()
	}
	if errors.Is(err, io.EOF) {
		return 0
	}
	return 255
}
