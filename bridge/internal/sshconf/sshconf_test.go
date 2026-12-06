package sshconf

import (
	"os"
	"path/filepath"
	"testing"
)

func writeConfig(t *testing.T, body string) (*Config, string) {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "config")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	return cfg, dir
}

func TestResolveAliasAppliesHostNamePortUserAndIdentity(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host lab
  HostName 11.0.1.11
  User root
  Port 2222
  IdentityFile ~/.ssh/id_lab
`)
	home := filepath.Join(dir, "home")
	got, err := cfg.Resolve("lab", home, "fallback")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if got.HostName != "11.0.1.11" {
		t.Errorf("HostName = %q, want 11.0.1.11", got.HostName)
	}
	if got.Port != 2222 {
		t.Errorf("Port = %d, want 2222", got.Port)
	}
	if got.User != "root" {
		t.Errorf("User = %q, want root", got.User)
	}
	if len(got.IdentityFiles) != 1 || got.IdentityFiles[0] != filepath.Join(home, ".ssh", "id_lab") {
		t.Errorf("IdentityFiles = %v, want expanded id_lab", got.IdentityFiles)
	}
}

func TestResolveFallsBackToDefaultsForUnknownAlias(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host lab
  HostName 11.0.1.11
`)
	got, err := cfg.Resolve("prod", filepath.Join(dir, "home"), "deploy")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if got.HostName != "prod" {
		t.Errorf("HostName = %q, want alias prod", got.HostName)
	}
	if got.Port != 22 {
		t.Errorf("Port = %d, want default 22", got.Port)
	}
	if got.User != "deploy" {
		t.Errorf("User = %q, want fallback deploy", got.User)
	}
	if len(got.IdentityFiles) != 0 {
		t.Errorf("IdentityFiles = %v, want none", got.IdentityFiles)
	}
}

func TestResolveUsesFirstObtainedValue(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host *
  User wildcard

Host web
  HostName 10.0.0.5
  User admin
`)
	got, err := cfg.Resolve("web", filepath.Join(dir, "home"), "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if got.User != "wildcard" {
		t.Errorf("User = %q, want first obtained wildcard", got.User)
	}
	if got.HostName != "10.0.0.5" {
		t.Errorf("HostName = %q, want 10.0.0.5", got.HostName)
	}
}

func TestResolveMatchesWildcardsAndNegations(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host *.lab !db.lab
  User labber
  Port 2200
`)
	home := filepath.Join(dir, "home")

	ok, err := cfg.Resolve("node1.lab", home, "")
	if err != nil {
		t.Fatalf("resolve node1.lab: %v", err)
	}
	if ok.User != "labber" || ok.Port != 2200 {
		t.Errorf("node1.lab = %+v, want lab user on 2200", ok)
	}

	negated, err := cfg.Resolve("db.lab", home, "fallback")
	if err != nil {
		t.Fatalf("resolve db.lab: %v", err)
	}
	if negated.User != "fallback" || negated.Port != 22 {
		t.Errorf("db.lab = %+v, want defaults", negated)
	}
}

func TestResolveParsesProxyJumpChain(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host bastion
  HostName 203.0.113.9
  User jump
  Port 2201

Host inner
  HostName 10.1.0.4
  User root
  ProxyJump bastion

Host chain
  HostName 10.2.0.8
  ProxyJump ops@bastion:2202,edge

Host edge
  HostName 10.9.9.9
`)
	home := filepath.Join(dir, "home")

	inner, err := cfg.Resolve("inner", home, "")
	if err != nil {
		t.Fatalf("resolve inner: %v", err)
	}
	if len(inner.ProxyJump) != 1 {
		t.Fatalf("inner ProxyJump = %+v, want 1 hop", inner.ProxyJump)
	}
	hop := inner.ProxyJump[0]
	if hop.Alias != "bastion" || hop.HostName != "203.0.113.9" || hop.User != "jump" || hop.Port != 2201 {
		t.Errorf("inner hop = %+v, want resolved bastion", hop)
	}

	chain, err := cfg.Resolve("chain", home, "")
	if err != nil {
		t.Fatalf("resolve chain: %v", err)
	}
	if len(chain.ProxyJump) != 2 {
		t.Fatalf("chain ProxyJump = %+v, want 2 hops", chain.ProxyJump)
	}
	if chain.ProxyJump[0].User != "ops" || chain.ProxyJump[0].Port != 2202 || chain.ProxyJump[0].HostName != "203.0.113.9" {
		t.Errorf("first hop = %+v, want ops on bastion:2202", chain.ProxyJump[0])
	}
	if chain.ProxyJump[1].Alias != "edge" || chain.ProxyJump[1].HostName != "10.9.9.9" || chain.ProxyJump[1].Port != 22 {
		t.Errorf("second hop = %+v, want resolved edge", chain.ProxyJump[1])
	}
}

func TestResolveIgnoresProxyJumpNone(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host direct
  ProxyJump none
`)
	got, err := cfg.Resolve("direct", filepath.Join(dir, "home"), "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if len(got.ProxyJump) != 0 {
		t.Errorf("ProxyJump = %+v, want none", got.ProxyJump)
	}
}

func TestLoadExpandsIncludeAndSkipsMatchBlocks(t *testing.T) {
	dir := t.TempDir()
	included := filepath.Join(dir, "extra.conf")
	if err := os.WriteFile(included, []byte("Host extra\n  HostName 192.0.2.7\n  Port 2022\n"), 0o600); err != nil {
		t.Fatalf("write include: %v", err)
	}
	root := filepath.Join(dir, "config")
	body := "Include " + included + "\n\nHost extra\n  User frommatch\n\nMatch host extra\n  User should-not-apply\n"
	if err := os.WriteFile(root, []byte(body), 0o600); err != nil {
		t.Fatalf("write root: %v", err)
	}
	cfg, err := Load(root)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	got, err := cfg.Resolve("extra", filepath.Join(dir, "home"), "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if got.HostName != "192.0.2.7" || got.Port != 2022 {
		t.Errorf("included values missing: %+v", got)
	}
	if got.User != "frommatch" {
		t.Errorf("User = %q, want from first Host block, Match ignored", got.User)
	}
}

func TestResolveSupportsEqualsSeparatorAndComments(t *testing.T) {
	cfg, dir := writeConfig(t, `
# leading comment
Host eq
  HostName=198.51.100.3   # trailing comment
  Port=2244
  IdentityFile "/keys/with space/id"
`)
	got, err := cfg.Resolve("eq", filepath.Join(dir, "home"), "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if got.HostName != "198.51.100.3" || got.Port != 2244 {
		t.Errorf("resolve = %+v, want equals-separated values", got)
	}
	if len(got.IdentityFiles) != 1 || got.IdentityFiles[0] != "/keys/with space/id" {
		t.Errorf("IdentityFiles = %v, want quoted path", got.IdentityFiles)
	}
}

func TestResolveExpandsIdentityFileTokens(t *testing.T) {
	cfg, dir := writeConfig(t, `
Host token
  HostName 10.3.3.3
  User ubuntu
  IdentityFile %d/.ssh/%r_%h_key
`)
	home := filepath.Join(dir, "home")
	got, err := cfg.Resolve("token", home, "")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	want := filepath.Join(home, ".ssh", "ubuntu_10.3.3.3_key")
	if len(got.IdentityFiles) != 1 || got.IdentityFiles[0] != want {
		t.Errorf("IdentityFiles = %v, want %q", got.IdentityFiles, want)
	}
}
