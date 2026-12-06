package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNewTokenIsHighEntropyAndUnique(t *testing.T) {
	a, err := New(TokenFromEnv, nil)
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	b, err := New(TokenFromEnv, nil)
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	if len(a.Token()) < 32 {
		t.Errorf("token length = %d, want >= 32", len(a.Token()))
	}
	if a.Token() == b.Token() {
		t.Error("two starts produced identical tokens")
	}
}

func TestTokenFromEnvOverrides(t *testing.T) {
	t.Setenv(TokenFromEnv, "fixed-test-token")
	a, err := New(TokenFromEnv, nil)
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	if a.Token() != "fixed-test-token" {
		t.Errorf("token = %q, want env override", a.Token())
	}
}

func TestRejectsMissingAndWrongTokens(t *testing.T) {
	a := mustAuth(t, "secret-token", nil)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	if a.Allow(rec, req) {
		t.Error("request without token allowed")
	}

	req = httptest.NewRequest(http.MethodGet, "/healthz", nil)
	req.Header.Set("Authorization", "Bearer nope")
	if a.Allow(httptest.NewRecorder(), req) {
		t.Error("wrong bearer token allowed")
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/healthz?token=wrong", nil)
	if a.Allow(rec, req) {
		t.Error("wrong query token allowed")
	}
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", rec.Code)
	}
}

func TestAcceptsBearerAndQueryToken(t *testing.T) {
	a := mustAuth(t, "secret-token", nil)
	req := httptest.NewRequest(http.MethodGet, "/api/hosts", nil)
	req.Header.Set("Authorization", "Bearer secret-token")
	if !a.Allow(httptest.NewRecorder(), req) {
		t.Error("bearer token rejected")
	}
	req = httptest.NewRequest(http.MethodGet, "/api/hosts?token=secret-token", nil)
	if !a.Allow(httptest.NewRecorder(), req) {
		t.Error("query token rejected")
	}
}

func TestOriginWhitelistLocalByDefault(t *testing.T) {
	a := mustAuth(t, "t", nil)
	cases := []struct {
		origin  string
		allowed bool
	}{
		{"http://localhost:5173", true},
		{"http://127.0.0.1:8787", true},
		{"http://[::1]:5173", true},
		{"http://localhost", true},
		{"https://evil.example.com", false},
		{"http://localhost.evil.com", false},
		{"null", false},
		{"file://", false},
	}
	for _, c := range cases {
		req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		req.Header.Set("Authorization", "Bearer t")
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		got := a.Allow(httptest.NewRecorder(), req)
		if got != c.allowed {
			t.Errorf("origin %q allowed = %v, want %v", c.origin, got, c.allowed)
		}
	}
}

func TestConfiguredOriginsExtendWhitelist(t *testing.T) {
	a := mustAuth(t, "t", []string{"https://studio.example.test", "http://192.168.1.20:5173"})
	for _, origin := range []string{"https://studio.example.test", "http://192.168.1.20:5173"} {
		req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		req.Header.Set("Authorization", "Bearer t")
		req.Header.Set("Origin", origin)
		if !a.Allow(httptest.NewRecorder(), req) {
			t.Errorf("configured origin %q rejected", origin)
		}
	}
	if a.AllowsOrigin("https://evil.example.com") {
		t.Error("unlisted origin allowed")
	}
}

func TestOriginRejectionMessageDoesNotEchoToken(t *testing.T) {
	a := mustAuth(t, "secret-token", nil)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/healthz?token=secret-token", nil)
	req.Header.Set("Origin", "https://evil.example.com")
	a.Allow(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("status = %d, want 403", rec.Code)
	}
	if strings.Contains(rec.Body.String(), "secret-token") {
		t.Errorf("error body leaks token: %s", rec.Body.String())
	}
}

func TestAuthHeaderWithWrongSchemeRejected(t *testing.T) {
	a := mustAuth(t, "tok", nil)
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	req.Header.Set("Authorization", "Basic tok")
	if a.Allow(httptest.NewRecorder(), req) {
		t.Error("non-bearer authorization accepted")
	}
}

func TestEmptyEnvTokenGeneratesRandom(t *testing.T) {
	t.Setenv(TokenFromEnv, "")
	a, err := New(TokenFromEnv, nil)
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	if len(a.Token()) < 32 {
		t.Errorf("token length = %d, want generated token", len(a.Token()))
	}
}

func mustAuth(t *testing.T, token string, origins []string) *Auth {
	t.Helper()
	t.Setenv(TokenFromEnv, token)
	a, err := New(TokenFromEnv, origins)
	if err != nil {
		t.Fatalf("new auth: %v", err)
	}
	return a
}
