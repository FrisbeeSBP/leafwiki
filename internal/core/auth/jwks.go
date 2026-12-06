package auth

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

var (
	ErrOAuthTokenInvalid = errors.New("invalid oauth token")
	ErrOAuthUserBanned   = errors.New("user is banned")
	ErrOAuthNotEnabled   = errors.New("oauth is not configured")
)

// OAuthClaims represents the verified identity claims extracted from a
// Frisbee OAuth RS256 access token.
type OAuthClaims struct {
	Sub       string
	Role      string
	Email     string
	Username  string
	Name      string
	AvatarURL string
	IsBanned  bool
	BanReason string
}

// AdminSignatureClaims represents verified claims from a 120-minute RS256 X-Admin-Signature.
type AdminSignatureClaims struct {
	Sub string
	AMR string
}

type jwksResponse struct {
	Keys []jwkKey `json:"keys"`
}

type jwkKey struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Alg string `json:"alg"`
	Use string `json:"use"`
	N   string `json:"n"`
	E   string `json:"e"`
}

// JWKSValidator verifies Frisbee OAuth RS256 JWTs against a remote JWKS
// endpoint with in-memory caching and an optional fallback URL (e.g. internal
// Docker network endpoint).
type JWKSValidator struct {
	primaryURL  string
	fallbackURL string
	httpClient  *http.Client
	ttl         time.Duration

	mu        sync.RWMutex
	keys      map[string]*rsa.PublicKey
	fetchedAt time.Time
}

// NewJWKSValidator constructs a validator for primaryURL and optional fallbackURL.
func NewJWKSValidator(primaryURL, fallbackURL string) *JWKSValidator {
	return &JWKSValidator{
		primaryURL:  strings.TrimSpace(primaryURL),
		fallbackURL: strings.TrimSpace(fallbackURL),
		httpClient:  &http.Client{Timeout: 10 * time.Second},
		ttl:         5 * time.Minute,
		keys:        map[string]*rsa.PublicKey{},
	}
}

func (v *JWKSValidator) ValidateToken(ctx context.Context, rawToken string) (*OAuthClaims, error) {
	if v == nil || (v.primaryURL == "" && v.fallbackURL == "") {
		return nil, ErrOAuthNotEnabled
	}
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return nil, ErrOAuthTokenInvalid
	}

	claims := jwt.MapClaims{}
	parsed, err := jwt.ParseWithClaims(rawToken, claims, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("%w: unexpected signing method %v", ErrOAuthTokenInvalid, token.Header["alg"])
		}
		kid, _ := token.Header["kid"].(string)
		return v.resolveKey(ctx, kid)
	}, jwt.WithValidMethods([]string{"RS256"}))
	if err != nil || !parsed.Valid {
		return nil, fmt.Errorf("%w: %v", ErrOAuthTokenInvalid, err)
	}

	sub, _ := claims["sub"].(string)
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return nil, fmt.Errorf("%w: missing sub claim", ErrOAuthTokenInvalid)
	}

	isBanned, _ := claims["is_banned"].(bool)
	banReason, _ := claims["ban_reason"].(string)
	if isBanned {
		return nil, ErrOAuthUserBanned
	}

	role, _ := claims["role"].(string)
	email, _ := claims["email"].(string)
	username, _ := claims["username"].(string)
	name, _ := claims["name"].(string)
	avatarURL, _ := claims["avatar_url"].(string)
	if avatarURL == "" {
		avatarURL, _ = claims["picture"].(string)
	}

	return &OAuthClaims{
		Sub:       sub,
		Role:      strings.TrimSpace(role),
		Email:     strings.TrimSpace(email),
		Username:  strings.TrimSpace(username),
		Name:      strings.TrimSpace(name),
		AvatarURL: strings.TrimSpace(avatarURL),
		IsBanned:  isBanned,
		BanReason: strings.TrimSpace(banReason),
	}, nil
}

// ValidateAdminSignature verifies a 120-minute RS256 X-Admin-Signature token against JWKS.
func (v *JWKSValidator) ValidateAdminSignature(ctx context.Context, rawToken string) (*AdminSignatureClaims, error) {
	if v == nil || (v.primaryURL == "" && v.fallbackURL == "") {
		return nil, ErrOAuthNotEnabled
	}
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" {
		return nil, ErrOAuthTokenInvalid
	}

	claims := jwt.MapClaims{}
	parsed, err := jwt.ParseWithClaims(rawToken, claims, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("%w: unexpected signing method %v", ErrOAuthTokenInvalid, token.Header["alg"])
		}
		kid, _ := token.Header["kid"].(string)
		return v.resolveKey(ctx, kid)
	}, jwt.WithValidMethods([]string{"RS256"}))
	if err != nil || !parsed.Valid {
		return nil, fmt.Errorf("%w: %v", ErrOAuthTokenInvalid, err)
	}

	typ, _ := claims["typ"].(string)
	if typ != "admin-sig" {
		return nil, fmt.Errorf("%w: unexpected token typ %q", ErrOAuthTokenInvalid, typ)
	}
	role, _ := claims["role"].(string)
	if !strings.EqualFold(strings.TrimSpace(role), "admin") {
		return nil, fmt.Errorf("%w: admin role missing", ErrOAuthTokenInvalid)
	}
	sub, _ := claims["sub"].(string)
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return nil, fmt.Errorf("%w: missing sub claim", ErrOAuthTokenInvalid)
	}
	amr, _ := claims["amr"].(string)

	return &AdminSignatureClaims{
		Sub: sub,
		AMR: strings.TrimSpace(amr),
	}, nil
}

func (v *JWKSValidator) resolveKey(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	if key := v.cachedKey(kid); key != nil {
		return key, nil
	}
	if err := v.refreshKeys(ctx); err != nil {
		return nil, err
	}
	if key := v.cachedKey(kid); key != nil {
		return key, nil
	}
	return nil, fmt.Errorf("%w: signing key not found for kid %q", ErrOAuthTokenInvalid, kid)
}

func (v *JWKSValidator) cachedKey(kid string) *rsa.PublicKey {
	v.mu.RLock()
	defer v.mu.RUnlock()
	if len(v.keys) == 0 || time.Since(v.fetchedAt) > v.ttl {
		return nil
	}
	if kid != "" {
		if k, ok := v.keys[kid]; ok {
			return k
		}
	}
	if len(v.keys) == 1 {
		for _, k := range v.keys {
			return k
		}
	}
	return nil
}

func (v *JWKSValidator) refreshKeys(ctx context.Context) error {
	urls := make([]string, 0, 2)
	if v.primaryURL != "" {
		urls = append(urls, v.primaryURL)
	}
	if v.fallbackURL != "" && v.fallbackURL != v.primaryURL {
		urls = append(urls, v.fallbackURL)
	}

	var lastErr error
	for _, u := range urls {
		keys, err := v.fetchJWKS(ctx, u)
		if err == nil && len(keys) > 0 {
			v.mu.Lock()
			v.keys = keys
			v.fetchedAt = time.Now()
			v.mu.Unlock()
			return nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = errors.New("no valid RSA keys in JWKS")
	}
	return lastErr
}

func (v *JWKSValidator) fetchJWKS(ctx context.Context, url string) (map[string]*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := v.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("jwks %s returned status %d", url, resp.StatusCode)
	}

	var doc jwksResponse
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return nil, err
	}

	out := make(map[string]*rsa.PublicKey, len(doc.Keys))
	for _, k := range doc.Keys {
		if k.Kty != "RSA" || k.N == "" || k.E == "" {
			continue
		}
		pub, err := parseRSAPublicKey(k.N, k.E)
		if err != nil {
			continue
		}
		keyID := k.Kid
		if keyID == "" {
			keyID = "default"
		}
		out[keyID] = pub
	}
	return out, nil
}

func parseRSAPublicKey(nB64, eB64 string) (*rsa.PublicKey, error) {
	nBytes, err := base64.RawURLEncoding.DecodeString(nB64)
	if err != nil {
		return nil, err
	}
	eBytes, err := base64.RawURLEncoding.DecodeString(eB64)
	if err != nil {
		return nil, err
	}
	n := new(big.Int).SetBytes(nBytes)
	e := new(big.Int).SetBytes(eBytes)
	if !e.IsInt64() {
		return nil, errors.New("invalid RSA exponent")
	}
	return &rsa.PublicKey{N: n, E: int(e.Int64())}, nil
}
