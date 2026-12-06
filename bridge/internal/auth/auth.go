package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
)

const TokenFromEnv = "OOOPS_BRIDGE_TOKEN"

type Auth struct {
	token   string
	origins map[string]struct{}
}

func New(tokenEnv string, extraOrigins []string) (*Auth, error) {
	token := strings.TrimSpace(envValue(tokenEnv))
	if token == "" {
		generated, err := generateToken()
		if err != nil {
			return nil, err
		}
		token = generated
	}
	a := &Auth{token: token, origins: map[string]struct{}{}}
	for _, origin := range extraOrigins {
		origin = normalizeOrigin(origin)
		if origin != "" {
			a.origins[origin] = struct{}{}
		}
	}
	return a, nil
}

func (a *Auth) Token() string {
	return a.token
}

func (a *Auth) Allow(w http.ResponseWriter, r *http.Request) bool {
	if !a.AllowsOrigin(r.Header.Get("Origin")) {
		writeError(w, http.StatusForbidden, "origin not allowed")
		return false
	}
	if !a.validToken(requestToken(r)) {
		writeError(w, http.StatusUnauthorized, "invalid or missing token")
		return false
	}
	return true
}

func (a *Auth) AllowsOrigin(origin string) bool {
	if origin == "" {
		return true
	}
	normalized := normalizeOrigin(origin)
	if normalized == "" {
		return false
	}
	if _, ok := a.origins[normalized]; ok {
		return true
	}
	u, err := url.Parse(normalized)
	if err != nil {
		return false
	}
	host := u.Hostname()
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func (a *Auth) validToken(candidate string) bool {
	if candidate == "" || len(candidate) != len(a.token) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(candidate), []byte(a.token)) == 1
}

func requestToken(r *http.Request) string {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(header) > 7 && strings.EqualFold(header[:7], "Bearer ") {
		return strings.TrimSpace(header[7:])
	}
	return r.URL.Query().Get("token")
}

func normalizeOrigin(origin string) string {
	origin = strings.TrimSpace(origin)
	if origin == "" || origin == "null" {
		return ""
	}
	u, err := url.Parse(origin)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
}

func envValue(key string) string {
	return os.Getenv(key)
}

func generateToken() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func writeError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
