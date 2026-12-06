package hosts

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"github.com/gxxc/ooops/bridge/internal/sshconf"
	"github.com/gxxc/ooops/bridge/internal/sshx"
	"gopkg.in/yaml.v3"
)

var idPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)

type Set struct {
	entries  []*entry
	byID     map[string]*entry
	origins  []string
	home     string
	config   *sshconf.Config
	basePath string
}

type entry struct {
	ID           string     `json:"id" yaml:"id"`
	Name         string     `json:"name" yaml:"name"`
	Host         string     `json:"host" yaml:"host"`
	User         string     `json:"user" yaml:"user"`
	Port         int        `json:"port" yaml:"port"`
	IdentityFile stringList `json:"identityFile" yaml:"identityFile"`
	Password     string     `json:"password" yaml:"password"`
	PasswordEnv  string     `json:"passwordEnv" yaml:"passwordEnv"`
	ProxyJump    stringList `json:"proxyJump" yaml:"proxyJump"`
	SSHAlias     string     `json:"sshAlias" yaml:"sshAlias"`
	Description  string     `json:"description" yaml:"description"`
}

type document struct {
	AllowedOrigins []string `json:"allowedOrigins" yaml:"allowedOrigins"`
	Origins        []string `json:"origins" yaml:"origins"`
	Hosts          []*entry `json:"hosts" yaml:"hosts"`
}

type Summary struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Host        string   `json:"host"`
	User        string   `json:"user"`
	Port        int      `json:"port"`
	Auth        string   `json:"auth"`
	HasPassword bool     `json:"hasPassword"`
	HasKey      bool     `json:"hasKey"`
	Jumps       []string `json:"jumps"`
	Description string   `json:"description,omitempty"`
}

type stringList []string

func (s *stringList) UnmarshalJSON(data []byte) error {
	var single string
	if err := json.Unmarshal(data, &single); err == nil {
		if single != "" {
			*s = stringList{single}
		}
		return nil
	}
	var list []string
	if err := json.Unmarshal(data, &list); err != nil {
		return err
	}
	*s = list
	return nil
}

func (s *stringList) UnmarshalYAML(node *yaml.Node) error {
	if node.Kind == yaml.ScalarNode {
		var single string
		if err := node.Decode(&single); err != nil {
			return err
		}
		if single != "" {
			*s = stringList{single}
		}
		return nil
	}
	var list []string
	if err := node.Decode(&list); err != nil {
		return err
	}
	*s = list
	return nil
}

func Load(path string, sshCfg *sshconf.Config, homeDir string) (*Set, error) {
	if sshCfg == nil {
		sshCfg = sshconf.Empty()
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return &Set{byID: map[string]*entry{}, home: homeDir, config: sshCfg, basePath: path}, nil
		}
		return nil, err
	}
	var doc document
	if strings.HasSuffix(strings.ToLower(path), ".json") {
		if err := json.Unmarshal(data, &doc); err != nil {
			return nil, fmt.Errorf("hosts: parse %s: %w", path, err)
		}
	} else if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("hosts: parse %s: %w", path, err)
	}

	set := &Set{
		byID:     map[string]*entry{},
		home:     homeDir,
		config:   sshCfg,
		basePath: path,
	}
	set.origins = append(set.origins, doc.AllowedOrigins...)
	set.origins = append(set.origins, doc.Origins...)
	for _, e := range doc.Hosts {
		if e == nil {
			return nil, fmt.Errorf("hosts: %s has null entry", path)
		}
		if err := e.validate(); err != nil {
			return nil, fmt.Errorf("hosts: %s: %w", path, err)
		}
		if _, dup := set.byID[e.ID]; dup {
			return nil, fmt.Errorf("hosts: duplicate host id %q", e.ID)
		}
		set.byID[e.ID] = e
		set.entries = append(set.entries, e)
	}
	return set, nil
}

func (e *entry) validate() error {
	if !idPattern.MatchString(e.ID) {
		return fmt.Errorf("invalid host id %q", e.ID)
	}
	if strings.TrimSpace(e.Host) == "" && strings.TrimSpace(e.SSHAlias) == "" {
		return fmt.Errorf("host %q needs host or sshAlias", e.ID)
	}
	if e.Port < 0 || e.Port > 65535 {
		return fmt.Errorf("host %q has invalid port %d", e.ID, e.Port)
	}
	return nil
}

func (s *Set) AllowedOrigins() []string {
	out := make([]string, len(s.origins))
	copy(out, s.origins)
	return out
}

func (s *Set) List() []Summary {
	out := make([]Summary, 0, len(s.entries))
	for _, e := range s.entries {
		hostName, port, user := e.Host, e.Port, e.User
		var jumps []string
		var identity []string
		if e.SSHAlias != "" {
			if resolved, err := s.config.Resolve(e.SSHAlias, s.home, ""); err == nil {
				hostName = resolved.HostName
				identity = resolved.IdentityFiles
				if user == "" {
					user = resolved.User
				}
				if port == 0 {
					port = resolved.Port
				}
				for _, hop := range resolved.ProxyJump {
					jumps = append(jumps, hop.Alias)
				}
			}
		}
		if hostName == "" {
			hostName = e.ID
		}
		if port == 0 {
			port = sshconf.DefaultPort
		}
		identity = append(identity, e.IdentityFile...)
		hasPassword := e.Password != "" || e.PasswordEnv != ""
		hasKey := len(identity) > 0
		if len(e.ProxyJump) > 0 {
			jumps = append([]string(nil), e.ProxyJump...)
		}
		out = append(out, Summary{
			ID:          e.ID,
			Name:        displayName(e),
			Host:        hostName,
			User:        user,
			Port:        port,
			Auth:        authLabel(hasKey, hasPassword),
			HasPassword: hasPassword,
			HasKey:      hasKey,
			Jumps:       nonNil(jumps),
			Description: e.Description,
		})
	}
	return out
}

func (s *Set) Resolve(id string) (sshx.Target, error) {
	return s.resolve(id, map[string]bool{})
}

func (s *Set) resolve(id string, seen map[string]bool) (sshx.Target, error) {
	e, ok := s.byID[id]
	if !ok {
		return sshx.Target{}, fmt.Errorf("hosts: unknown host %q", id)
	}
	if seen[id] {
		return sshx.Target{}, fmt.Errorf("hosts: proxyJump cycle at %q", id)
	}
	seen[id] = true

	target := sshx.Target{ID: e.ID, HostName: e.Host, Port: e.Port, User: e.User, Password: e.Password}
	if e.SSHAlias != "" {
		resolved, err := s.config.Resolve(e.SSHAlias, s.home, "")
		if err != nil {
			return sshx.Target{}, fmt.Errorf("hosts: resolve ssh alias %q: %w", e.SSHAlias, err)
		}
		target.HostName = resolved.HostName
		target.IdentityFiles = append(target.IdentityFiles, resolved.IdentityFiles...)
		if target.User == "" {
			target.User = resolved.User
		}
		if target.Port == 0 {
			target.Port = resolved.Port
		}
		target.Jumps = append(target.Jumps, resolved.ProxyJump...)
	}
	if target.HostName == "" {
		target.HostName = e.ID
	}
	if target.Port == 0 {
		target.Port = sshconf.DefaultPort
	}
	for _, raw := range e.IdentityFile {
		target.IdentityFiles = append(target.IdentityFiles, s.expandPath(raw))
	}
	if e.PasswordEnv != "" {
		value, ok := os.LookupEnv(e.PasswordEnv)
		if !ok || value == "" {
			return sshx.Target{}, fmt.Errorf("hosts: host %q passwordEnv %q is not set", e.ID, e.PasswordEnv)
		}
		target.Password = value
	}
	if len(e.ProxyJump) > 0 {
		target.Jumps = nil
		for _, jumpID := range e.ProxyJump {
			hop, err := s.resolve(jumpID, seen)
			if err != nil {
				return sshx.Target{}, err
			}
			target.Jumps = append(target.Jumps, sshconf.Hop{
				Alias:         hop.ID,
				HostName:      hop.HostName,
				Port:          hop.Port,
				User:          hop.User,
				IdentityFiles: hop.IdentityFiles,
				Password:      hop.Password,
			})
		}
	}
	target.Auth = authLabel(len(target.IdentityFiles) > 0, target.Password != "")
	return target, nil
}

func (s *Set) expandPath(raw string) string {
	raw = strings.TrimSpace(raw)
	if strings.HasPrefix(raw, "~") {
		rest := strings.TrimPrefix(raw, "~")
		rest = strings.TrimPrefix(rest, "/")
		rest = strings.TrimPrefix(rest, `\`)
		if rest == "" {
			return s.home
		}
		return filepath.Join(s.home, filepath.FromSlash(rest))
	}
	if !filepath.IsAbs(raw) {
		base := s.home
		if s.basePath != "" {
			base = filepath.Dir(s.basePath)
		}
		return filepath.Join(base, raw)
	}
	return raw
}

func authLabel(hasKey, hasPassword bool) string {
	methods := []string{}
	if hasKey {
		methods = append(methods, "publickey")
	}
	if hasPassword {
		methods = append(methods, "password")
	}
	if len(methods) == 0 {
		return "agent"
	}
	sort.Strings(methods)
	return strings.Join(methods, "+")
}

func displayName(e *entry) string {
	if strings.TrimSpace(e.Name) != "" {
		return e.Name
	}
	return e.ID
}

func nonNil(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func (s *Set) IDs() []string {
	ids := make([]string, 0, len(s.entries))
	for _, e := range s.entries {
		ids = append(ids, e.ID)
	}
	return ids
}

