package sshconf

import (
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
)

const (
	DefaultPort = 22
	maxInclude  = 64
	maxJumpHops = 8
)

type Hop struct {
	Alias         string
	HostName      string
	Port          int
	User          string
	IdentityFiles []string
	Password      string
}

type Host struct {
	Alias         string
	HostName      string
	Port          int
	User          string
	IdentityFiles []string
	ProxyJump     []Hop
}

func (h Host) Address() string {
	return fmt.Sprintf("%s:%d", h.HostName, h.Port)
}

type Config struct {
	blocks []block
}

type block struct {
	patterns []string
	options  []option
}

type option struct {
	key   string
	value string
}

func Empty() *Config {
	return &Config{}
}

func Load(path string) (*Config, error) {
	cfg := &Config{}
	if err := cfg.loadFile(path, 0); err != nil {
		return nil, err
	}
	return cfg, nil
}

func LoadOptional(path string) (*Config, error) {
	cfg, err := Load(path)
	if err != nil && errors.Is(err, os.ErrNotExist) {
		return Empty(), nil
	}
	return cfg, err
}

func (c *Config) loadFile(path string, depth int) error {
	if depth > maxInclude {
		return fmt.Errorf("sshconf: include depth exceeded at %s", path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return c.parse(string(data), filepath.Dir(path), depth)
}

func (c *Config) parse(body, baseDir string, depth int) error {
	var current *block
	inMatch := false
	for _, raw := range strings.Split(body, "\n") {
		line := strings.TrimSpace(stripComment(raw))
		if line == "" {
			continue
		}
		key, value := splitDirective(line)
		switch strings.ToLower(key) {
		case "host":
			inMatch = false
			c.blocks = append(c.blocks, block{patterns: strings.Fields(value)})
			current = &c.blocks[len(c.blocks)-1]
			continue
		case "match":
			inMatch = true
			current = nil
			continue
		case "include":
			if inMatch {
				continue
			}
			if err := c.include(value, baseDir, depth); err != nil {
				return err
			}
			continue
		}
		if inMatch || current == nil {
			continue
		}
		current.options = append(current.options, option{key: strings.ToLower(key), value: value})
	}
	return nil
}

func (c *Config) include(patterns, baseDir string, depth int) error {
	for _, p := range strings.Fields(patterns) {
		p = expandHome(p)
		if !filepath.IsAbs(p) {
			p = filepath.Join(baseDir, p)
		}
		matches, err := filepath.Glob(p)
		if err != nil {
			return fmt.Errorf("sshconf: bad include pattern %q: %w", p, err)
		}
		for _, m := range matches {
			if err := c.loadFile(m, depth+1); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		}
	}
	return nil
}

func stripComment(line string) string {
	var quote rune
	for i, r := range line {
		switch {
		case quote != 0:
			if r == quote {
				quote = 0
			}
		case r == '"' || r == '\'':
			quote = r
		case r == '#':
			return line[:i]
		}
	}
	return line
}

func splitDirective(line string) (string, string) {
	if idx := strings.IndexAny(line, " \t="); idx >= 0 {
		key := line[:idx]
		rest := strings.TrimLeft(line[idx:], " \t=")
		return key, unquote(rest)
	}
	return line, ""
}

func unquote(value string) string {
	value = strings.TrimSpace(value)
	if len(value) >= 2 {
		if (value[0] == '"' && value[len(value)-1] == '"') || (value[0] == '\'' && value[len(value)-1] == '\'') {
			return value[1 : len(value)-1]
		}
	}
	return value
}

func (c *Config) Resolve(alias, homeDir, fallbackUser string) (Host, error) {
	return c.resolve(alias, homeDir, fallbackUser, 0)
}

func (c *Config) resolve(alias, homeDir, fallbackUser string, depth int) (Host, error) {
	if depth > maxJumpHops {
		return Host{}, fmt.Errorf("sshconf: proxy jump chain too deep for %q", alias)
	}
	values := c.collect(alias)
	host := Host{Alias: alias}
	host.HostName = values.first("hostname", alias)
	host.Port = parsePort(values.first("port", ""))
	host.User = values.first("user", fallbackUser)

	ctx := tokenContext{home: homeDir, hostname: host.HostName, user: host.User}
	for _, raw := range values.all("identityfile") {
		expanded := ctx.expand(expandHome(raw, homeDir))
		if strings.HasPrefix(raw, "~") || strings.Contains(raw, "%d") {
			expanded = filepath.Clean(filepath.FromSlash(expanded))
		}
		host.IdentityFiles = append(host.IdentityFiles, expanded)
	}

	jumps, err := c.resolveJumps(values.first("proxyjump", ""), homeDir, depth)
	if err != nil {
		return Host{}, err
	}
	host.ProxyJump = jumps
	return host, nil
}

func (c *Config) resolveJumps(spec, homeDir string, depth int) ([]Hop, error) {
	spec = strings.TrimSpace(spec)
	if spec == "" || strings.EqualFold(spec, "none") {
		return nil, nil
	}
	var hops []Hop
	for _, part := range strings.Split(spec, ",") {
		part = strings.TrimSpace(part)
		if part == "" || strings.EqualFold(part, "none") {
			continue
		}
		hopUser, hopHost, hopPort := parseJumpSpec(part)
		resolved, err := c.resolve(hopHost, homeDir, "", depth+1)
		if err != nil {
			return nil, err
		}
		hop := Hop{
			Alias:         hopHost,
			HostName:      resolved.HostName,
			Port:          resolved.Port,
			User:          resolved.User,
			IdentityFiles: resolved.IdentityFiles,
		}
		if hopUser != "" {
			hop.User = hopUser
		}
		if hopPort != 0 {
			hop.Port = hopPort
		}
		hops = append(hops, hop)
	}
	return hops, nil
}

func parseJumpSpec(spec string) (user, host string, port int) {
	host = spec
	if at := strings.LastIndex(host, "@"); at >= 0 {
		user = host[:at]
		host = host[at+1:]
	}
	if strings.HasPrefix(host, "[") {
		if end := strings.Index(host, "]"); end > 0 {
			inner := host[1:end]
			if rest := strings.TrimPrefix(host[end+1:], ":"); rest != "" {
				port = parsePort(rest)
			}
			return user, inner, port
		}
	}
	if idx := strings.LastIndex(host, ":"); idx >= 0 && strings.Count(host, ":") == 1 {
		port = parsePort(host[idx+1:])
		host = host[:idx]
	}
	return user, host, port
}

func parsePort(value string) int {
	if value == "" {
		return DefaultPort
	}
	n, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || n <= 0 || n > 65535 {
		return DefaultPort
	}
	return n
}

func (c *Config) collect(alias string) optionSet {
	set := optionSet{values: map[string][]string{}}
	for _, b := range c.blocks {
		if !b.matches(alias) {
			continue
		}
		for _, opt := range b.options {
			set.values[opt.key] = append(set.values[opt.key], opt.value)
		}
	}
	return set
}

func (b block) matches(alias string) bool {
	if len(b.patterns) == 0 {
		return false
	}
	positive, matched := false, false
	for _, p := range b.patterns {
		if strings.HasPrefix(p, "!") {
			if matchPattern(strings.TrimPrefix(p, "!"), alias) {
				return false
			}
			continue
		}
		positive = true
		if matchPattern(p, alias) {
			matched = true
		}
	}
	return positive && matched
}

func matchPattern(pattern, alias string) bool {
	if pattern == "*" {
		return true
	}
	ok, err := path.Match(pattern, alias)
	if err != nil {
		return false
	}
	return ok
}

type optionSet struct {
	values map[string][]string
}

func (s optionSet) all(key string) []string {
	return s.values[key]
}

func (s optionSet) first(key, fallback string) string {
	if vals := s.values[key]; len(vals) > 0 && vals[0] != "" {
		return vals[0]
	}
	return fallback
}

type tokenContext struct {
	home     string
	hostname string
	user     string
}

func (t tokenContext) expand(value string) string {
	var b strings.Builder
	for i := 0; i < len(value); i++ {
		if value[i] != '%' || i+1 >= len(value) {
			b.WriteByte(value[i])
			continue
		}
		i++
		switch value[i] {
		case '%':
			b.WriteByte('%')
		case 'd':
			b.WriteString(t.home)
		case 'h':
			b.WriteString(t.hostname)
		case 'r':
			b.WriteString(t.user)
		case 'u':
			b.WriteString(os.Getenv("USERNAME"))
		default:
			b.WriteByte('%')
			b.WriteByte(value[i])
		}
	}
	return b.String()
}

func expandHome(p string, homeDir ...string) string {
	if !strings.HasPrefix(p, "~") {
		return p
	}
	home := ""
	if len(homeDir) > 0 {
		home = homeDir[0]
	}
	if home == "" {
		home, _ = os.UserHomeDir()
	}
	rest := strings.TrimPrefix(p, "~")
	rest = strings.TrimPrefix(rest, string(filepath.Separator))
	if rest == "" {
		return home
	}
	return filepath.Join(home, rest)
}
