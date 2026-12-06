package hosts

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gxxc/ooops/bridge/internal/sshconf"
)

func write(t *testing.T, dir, name, body string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
	return path
}

func loadJSON(t *testing.T, body string) (*Set, string) {
	t.Helper()
	dir := t.TempDir()
	path := write(t, dir, "hosts.json", body)
	set, err := Load(path, sshconf.Empty(), filepath.Join(dir, "home"))
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	return set, dir
}

func TestLoadJSONExposesMultipleHosts(t *testing.T) {
	set, _ := loadJSON(t, `{
  "hosts": [
    {"id": "vm11", "name": "VM 11", "host": "11.0.1.11", "user": "root", "port": 2222},
    {"id": "vm12", "name": "VM 12", "host": "11.0.1.12", "user": "root"}
  ]
}`)
	list := set.List()
	if len(list) != 2 {
		t.Fatalf("len = %d, want 2", len(list))
	}
	if list[0].ID != "vm11" || list[0].Port != 2222 {
		t.Errorf("first = %+v", list[0])
	}
	if list[1].Port != 22 {
		t.Errorf("default port = %d, want 22", list[1].Port)
	}
}

func TestLoadRejectsDuplicateAndMissingIDs(t *testing.T) {
	dir := t.TempDir()
	dup := write(t, dir, "dup.json", `{"hosts":[{"id":"a","host":"h1"},{"id":"a","host":"h2"}]}`)
	if _, err := Load(dup, sshconf.Empty(), dir); err == nil {
		t.Error("duplicate id accepted")
	}
	missing := write(t, dir, "missing.json", `{"hosts":[{"host":"h1"}]}`)
	if _, err := Load(missing, sshconf.Empty(), dir); err == nil {
		t.Error("missing id accepted")
	}
}

func TestSummaryNeverLeaksSecrets(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("OOOPS_TEST_PW", "super-secret-value")
	set, _ := func() (*Set, string) {
		return loadJSON(t, `{
  "hosts": [
    {
      "id": "pw",
      "name": "Password host",
      "host": "10.0.0.9",
      "user": "root",
      "passwordEnv": "OOOPS_TEST_PW",
      "identityFile": "~/.ssh/id_secret"
    }
  ]
}`)
	}()
	raw, err := json.Marshal(set.List())
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	text := string(raw)
	for _, secret := range []string{"super-secret-value", "id_secret", "passwordEnv", "identityFile"} {
		if strings.Contains(text, secret) {
			t.Errorf("summary leaks %q: %s", secret, text)
		}
	}
	summary := set.List()[0]
	if !summary.HasPassword || !summary.HasKey {
		t.Errorf("summary auth flags = %+v, want both true", summary)
	}
	if summary.Auth != "password+publickey" {
		t.Errorf("Auth = %q", summary.Auth)
	}
	_ = dir
}

func TestResolveAuthExpandsEnvPassword(t *testing.T) {
	dir := t.TempDir()
	home := filepath.Join(dir, "home")
	path := write(t, dir, "hosts.json", `{
  "hosts": [
    {"id": "pw", "host": "10.0.0.9", "user": "root", "passwordEnv": "OOOPS_TEST_PW", "identityFile": "~/.ssh/id_key"}
  ]
}`)
	t.Setenv("OOOPS_TEST_PW", "from-env")
	set, err := Load(path, sshconf.Empty(), home)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	target, err := set.Resolve("pw")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if target.Password != "from-env" {
		t.Errorf("Password = %q, want env value", target.Password)
	}
	if want := filepath.Join(home, ".ssh", "id_key"); len(target.IdentityFiles) != 1 || target.IdentityFiles[0] != want {
		t.Errorf("IdentityFiles = %v, want %q", target.IdentityFiles, want)
	}
}

func TestResolveAuthFailsWhenEnvMissing(t *testing.T) {
	set, _ := loadJSON(t, `{"hosts":[{"id":"pw","host":"h","user":"root","passwordEnv":"OOOPS_NOT_SET_123"}]}`)
	if _, err := set.Resolve("pw"); err == nil {
		t.Fatal("resolve succeeded with missing env password")
	}
}

func TestResolveUnknownHost(t *testing.T) {
	set, _ := loadJSON(t, `{"hosts":[]}`)
	if _, err := set.Resolve("nope"); err == nil {
		t.Fatal("unknown host resolved")
	}
}

func TestLoadYAML(t *testing.T) {
	dir := t.TempDir()
	path := write(t, dir, "hosts.yaml", `allowedOrigins:
  - http://localhost:5173
hosts:
  - id: yamlhost
    name: YAML Host
    host: 192.0.2.10
    port: 2200
    user: ubuntu
    password: plain-yaml-password
`)
	set, err := Load(path, sshconf.Empty(), filepath.Join(dir, "home"))
	if err != nil {
		t.Fatalf("load yaml: %v", err)
	}
	if origins := set.AllowedOrigins(); len(origins) != 1 || origins[0] != "http://localhost:5173" {
		t.Errorf("origins = %v", origins)
	}
	target, err := set.Resolve("yamlhost")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if target.Port != 2200 || target.Password != "plain-yaml-password" {
		t.Errorf("target = %+v", target)
	}
}

func TestResolveUsesSSHConfigAliasWithOverrides(t *testing.T) {
	dir := t.TempDir()
	sshPath := write(t, dir, "ssh_config", `
Host lab
  HostName 11.0.1.11
  User root
  Port 2200
  IdentityFile ~/.ssh/id_lab
  ProxyJump bastion

Host bastion
  HostName 203.0.113.5
  User jump
`)
	sshCfg, err := sshconf.Load(sshPath)
	if err != nil {
		t.Fatalf("sshconf: %v", err)
	}
	path := write(t, dir, "hosts.json", `{
  "hosts": [
    {"id": "lab", "name": "Lab", "sshAlias": "lab", "user": "ubuntu", "port": 2022}
  ]
}`)
	home := filepath.Join(dir, "home")
	set, err := Load(path, sshCfg, home)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	target, err := set.Resolve("lab")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if target.HostName != "11.0.1.11" || target.Port != 2022 || target.User != "ubuntu" {
		t.Errorf("overrides not applied: %+v", target)
	}
	if len(target.Jumps) != 1 || target.Jumps[0].HostName != "203.0.113.5" || target.Jumps[0].User != "jump" {
		t.Errorf("jumps = %+v", target.Jumps)
	}
	if target.Auth != "publickey" {
		t.Errorf("Auth = %q", target.Auth)
	}
}

func TestProxyJumpHostIDsChainWithoutSSHConfig(t *testing.T) {
	set, _ := loadJSON(t, `{
  "hosts": [
    {"id": "bastion", "host": "203.0.113.5", "user": "jump", "identityFile": "~/.ssh/id_jump"},
    {"id": "inner", "host": "10.1.0.4", "user": "root", "proxyJump": ["bastion"]}
  ]
}`)
	target, err := set.Resolve("inner")
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if len(target.Jumps) != 1 {
		t.Fatalf("jumps = %+v", target.Jumps)
	}
	if target.Jumps[0].HostName != "203.0.113.5" || target.Jumps[0].User != "jump" || target.Jumps[0].Port != 22 {
		t.Errorf("jump = %+v", target.Jumps[0])
	}
}

func TestMissingFileFallsBackToEmptySet(t *testing.T) {
	set, err := Load(filepath.Join(t.TempDir(), "absent.yaml"), sshconf.Empty(), t.TempDir())
	if err != nil {
		t.Fatalf("load missing: %v", err)
	}
	if len(set.List()) != 0 {
		t.Errorf("hosts = %v, want empty", set.List())
	}
}

func TestInvalidHostEntriesRejected(t *testing.T) {
	dir := t.TempDir()
	bad := write(t, dir, "bad.json", `{"hosts":[{"id":"x"}]}`)
	if _, err := Load(bad, sshconf.Empty(), dir); err == nil {
		t.Error("host without host/alias accepted")
	}
	badID := write(t, dir, "badid.json", `{"hosts":[{"id":"has space","host":"h"}]}`)
	if _, err := Load(badID, sshconf.Empty(), dir); err == nil {
		t.Error("invalid id accepted")
	}
}

func TestExampleManifestLoads(t *testing.T) {
	path := filepath.Join("..", "..", "hosts.example.yaml")
	cfg, err := sshconf.Load(filepath.Join(t.TempDir(), "config"))
	if err != nil && !os.IsNotExist(err) {
		t.Fatalf("sshconf: %v", err)
	}
	set, err := Load(path, cfg, t.TempDir())
	if err != nil {
		t.Fatalf("load example: %v", err)
	}
	ids := set.IDs()
	if len(ids) != 5 {
		t.Fatalf("ids = %v, want 5 hosts", ids)
	}
	for _, s := range set.List() {
		if s.Host == "" || s.Port <= 0 {
			t.Errorf("summary incomplete: %+v", s)
		}
	}
	prod, err := set.Resolve("prod")
	if err != nil {
		t.Fatalf("resolve prod: %v", err)
	}
	if len(prod.Jumps) != 1 || prod.Jumps[0].HostName != "203.0.113.10" {
		t.Errorf("prod jumps = %+v", prod.Jumps)
	}
}
