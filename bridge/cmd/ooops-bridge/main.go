package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/gxxc/ooops/bridge/internal/auth"
	"github.com/gxxc/ooops/bridge/internal/hosts"
	"github.com/gxxc/ooops/bridge/internal/server"
	"github.com/gxxc/ooops/bridge/internal/sshconf"
	"github.com/gxxc/ooops/bridge/internal/sshx"
)

var version = "0.1.0"

func main() {
	if err := run(); err != nil {
		log.Fatalf("ooops-bridge: %v", err)
	}
}

func run() error {
	addr := flag.String("addr", server.DefaultAddr, "loopback listen address")
	configPath := flag.String("config", "", "hosts manifest path (default ~/.ooops/hosts.yaml)")
	token := flag.String("token", "", "fixed access token (default random per start)")
	flag.Parse()

	if err := server.ValidateAddr(*addr); err != nil {
		return err
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return fmt.Errorf("resolve home dir: %w", err)
	}
	if *token != "" && os.Getenv(auth.TokenFromEnv) == "" {
		if err := os.Setenv(auth.TokenFromEnv, *token); err != nil {
			return fmt.Errorf("set token: %w", err)
		}
	}
	path := *configPath
	if path == "" {
		path = filepath.Join(home, ".ooops", "hosts.yaml")
	}
	sshCfg, err := sshconf.LoadOptional(filepath.Join(home, ".ssh", "config"))
	if err != nil {
		return fmt.Errorf("load ssh config: %w", err)
	}
	hostSet, err := hosts.Load(path, sshCfg, home)
	if err != nil {
		return fmt.Errorf("load hosts: %w", err)
	}
	authn, err := auth.New(auth.TokenFromEnv, hostSet.AllowedOrigins())
	if err != nil {
		return fmt.Errorf("init auth: %w", err)
	}
	srv, err := server.New(server.Options{
		Version: version,
		Auth:    authn,
		Hosts:   hostSet,
		Dialer:  &sshx.SSHDialer{},
		Logger:  log.Printf,
	})
	if err != nil {
		return err
	}
	ln, err := server.Listen(*addr)
	if err != nil {
		return err
	}
	httpServer := &http.Server{
		Handler:           srv,
		ReadHeaderTimeout: 10 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	log.Printf("ooops-bridge %s listening on http://%s", version, ln.Addr().String())
	log.Printf("config: %s (%d hosts)", path, len(hostSet.List()))
	log.Printf("token: %s", authn.Token())
	log.Printf("use: Authorization: Bearer <token> or ?token=<token>")

	serveErr := make(chan error, 1)
	go func() {
		serveErr <- httpServer.Serve(ln)
	}()
	select {
	case err := <-serveErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return httpServer.Shutdown(shutdownCtx)
}
