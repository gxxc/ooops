package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/gxxc/ooops/bridge/internal/auth"
	"github.com/gxxc/ooops/bridge/internal/hosts"
	"github.com/gxxc/ooops/bridge/internal/sshx"
	"github.com/gxxc/ooops/bridge/internal/term"
)

const (
	DefaultAddr = "127.0.0.1:8787"
	readLimit   = 1 << 20
)

type HostSource interface {
	List() []hosts.Summary
	Resolve(id string) (sshx.Target, error)
}

type Options struct {
	Version string
	Auth    *auth.Auth
	Hosts   HostSource
	Dialer  sshx.Dialer
	Logger  func(format string, args ...any)
}

type Server struct {
	version string
	auth    *auth.Auth
	hosts   HostSource
	dialer  sshx.Dialer
	logf    func(format string, args ...any)
	mux     *http.ServeMux
}

func New(opts Options) (*Server, error) {
	if opts.Auth == nil {
		return nil, errors.New("server: auth is required")
	}
	if opts.Hosts == nil {
		return nil, errors.New("server: host source is required")
	}
	if opts.Dialer == nil {
		return nil, errors.New("server: dialer is required")
	}
	if opts.Version == "" {
		opts.Version = "dev"
	}
	if opts.Logger == nil {
		opts.Logger = func(string, ...any) {}
	}
	s := &Server{
		version: opts.Version,
		auth:    opts.Auth,
		hosts:   opts.Hosts,
		dialer:  opts.Dialer,
		logf:    opts.Logger,
		mux:     http.NewServeMux(),
	}
	s.mux.HandleFunc("/healthz", s.handleHealth)
	s.mux.HandleFunc("/api/ping", s.handlePing)
	s.mux.HandleFunc("/api/hosts", s.handleHosts)
	s.mux.HandleFunc("/ws/terminal", s.handleTerminal)
	s.mux.HandleFunc("/", s.handleNotFound)
	return s, nil
}

func (s *Server) Token() string { return s.auth.Token() }

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	origin := r.Header.Get("Origin")
	if origin != "" {
		if !s.auth.AllowsOrigin(origin) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "origin not allowed"})
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Add("Vary", "Origin")
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	s.mux.ServeHTTP(w, r)
}

func ValidateAddr(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("server: invalid address %q: %w", addr, err)
	}
	if host == "" {
		return fmt.Errorf("server: address %q must specify a loopback host", addr)
	}
	if strings.EqualFold(host, "localhost") {
		return nil
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return fmt.Errorf("server: address %q is not a loopback address", addr)
	}
	return nil
}

func Listen(addr string) (net.Listener, error) {
	if err := ValidateAddr(addr); err != nil {
		return nil, err
	}
	return net.Listen("tcp", addr)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	if !s.auth.Allow(w, r) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "version": s.version})
}

func (s *Server) handlePing(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "version": s.version})
}

func (s *Server) handleHosts(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	if !s.auth.Allow(w, r) {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"hosts": s.hosts.List()})
}

func (s *Server) handleNotFound(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
}

type clientMessage struct {
	Type string `json:"type"`
	Cols int    `json:"cols"`
	Rows int    `json:"rows"`
	Data string `json:"data"`
}

type readyMessage struct {
	Type string `json:"type"`
	Host string `json:"host"`
	Cols int    `json:"cols"`
	Rows int    `json:"rows"`
}

type exitMessage struct {
	Type string `json:"type"`
	Code int    `json:"code"`
}

type errorMessage struct {
	Type    string `json:"type"`
	Message string `json:"message"`
}

type wsOutput struct {
	conn *websocket.Conn
	mu   sync.Mutex
	gate sync.RWMutex
	ctx  context.Context
}

func (o *wsOutput) write(typ websocket.MessageType, payload []byte) error {
	o.gate.RLock()
	defer o.gate.RUnlock()
	o.mu.Lock()
	defer o.mu.Unlock()
	ctx, cancel := context.WithTimeout(o.ctx, 5*time.Second)
	defer cancel()
	return o.conn.Write(ctx, typ, payload)
}

func (o *wsOutput) writeRaw(typ websocket.MessageType, payload []byte) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	ctx, cancel := context.WithTimeout(o.ctx, 5*time.Second)
	defer cancel()
	return o.conn.Write(ctx, typ, payload)
}

func (o *wsOutput) Output(p []byte) error {
	return o.write(websocket.MessageBinary, p)
}

func (o *wsOutput) Control(payload []byte) error {
	return o.write(websocket.MessageText, payload)
}

func (o *wsOutput) Exit(code int) {
	payload, _ := json.Marshal(exitMessage{Type: "exit", Code: code})
	_ = o.write(websocket.MessageText, payload)
	_ = o.conn.Close(websocket.StatusNormalClosure, "session ended")
}

func (s *Server) handleTerminal(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	if !s.auth.Allow(w, r) {
		return
	}
	hostID := r.URL.Query().Get("host")
	if hostID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing host parameter"})
		return
	}
	size := term.Size{Cols: parseSize(r.URL.Query().Get("cols"), term.DefaultCols), Rows: parseSize(r.URL.Query().Get("rows"), term.DefaultRows)}

	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		OriginPatterns:  []string{"*"},
		CompressionMode: websocket.CompressionDisabled,
	})
	if err != nil {
		s.logf("server: websocket accept: %v", err)
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(readLimit)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	out := &wsOutput{conn: conn, ctx: ctx}

	sendControl := func(v any) {
		payload, _ := json.Marshal(v)
		_ = out.Control(payload)
	}

	target, err := s.hosts.Resolve(hostID)
	if err != nil {
		sendControl(errorMessage{Type: "error", Message: err.Error()})
		_ = conn.Close(websocket.StatusPolicyViolation, "unknown host")
		return
	}

	terminal, err := term.Start(ctx, s.dialer, target, size, out)
	if err != nil {
		sendControl(errorMessage{Type: "error", Message: err.Error()})
		_ = conn.Close(websocket.StatusInternalError, "dial failed")
		return
	}
	defer terminal.Close()

	out.gate.Lock()
	ready, _ := json.Marshal(readyMessage{Type: "ready", Host: target.ID, Cols: size.Cols, Rows: size.Rows})
	err = out.writeRaw(websocket.MessageText, ready)
	out.gate.Unlock()
	if err != nil {
		return
	}

	for {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		if typ == websocket.MessageBinary {
			if _, err := terminal.Write(data); err != nil {
				sendControl(errorMessage{Type: "error", Message: err.Error()})
				return
			}
			continue
		}
		var msg clientMessage
		if err := json.Unmarshal(data, &msg); err != nil {
			sendControl(errorMessage{Type: "error", Message: "invalid control message"})
			continue
		}
		switch msg.Type {
		case "resize":
			if err := terminal.Resize(msg.Cols, msg.Rows); err != nil {
				sendControl(errorMessage{Type: "error", Message: err.Error()})
			}
		case "input":
			if msg.Data != "" {
				if _, err := terminal.Write([]byte(msg.Data)); err != nil {
					sendControl(errorMessage{Type: "error", Message: err.Error()})
					return
				}
			}
		case "ping":
			sendControl(map[string]string{"type": "pong"})
		default:
			sendControl(errorMessage{Type: "error", Message: "unknown message type: " + msg.Type})
		}
	}
}

func parseSize(raw string, fallback int) int {
	if raw == "" {
		return fallback
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
