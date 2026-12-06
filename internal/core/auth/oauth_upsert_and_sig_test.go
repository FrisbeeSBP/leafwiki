package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestUpsertOAuthUser_PrioritizesOAuthEmailAndUsernameOverLegacy(t *testing.T) {
	store, err := NewUserStore(t.TempDir())
	if err != nil {
		t.Fatalf("NewUserStore: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	svc := NewUserService(store)

	// Seed a legacy local user occupying the real email & username
	legacy := &User{
		ID:       "legacy-local-1",
		Username: "ShtormX",
		Email:    "real@frisbeesbp.ru",
		Role:     RoleViewer,
	}
	if err := store.CreateUser(legacy); err != nil {
		t.Fatalf("seed legacy: %v", err)
	}

	// OAuth login with the same real email & username must take priority
	claims := &OAuthClaims{
		Sub:       "7c33baf2-708c-4d16-970d-7b2e8f37aed5",
		Role:      "admin",
		Email:     "real@frisbeesbp.ru",
		Username:  "ShtormX",
		Name:      "ShtormX",
		AvatarURL: "https://auth.frisbeesbp.ru/avatar.png",
	}
	u, err := svc.UpsertOAuthUser(claims)
	if err != nil {
		t.Fatalf("UpsertOAuthUser: %v", err)
	}
	if u.Email != "real@frisbeesbp.ru" {
		t.Fatalf("expected real email, got %q", u.Email)
	}
	if u.Username != "ShtormX" {
		t.Fatalf("expected OAuth username ShtormX, got %q", u.Username)
	}
	if u.AvatarURL != "https://auth.frisbeesbp.ru/avatar.png" {
		t.Fatalf("expected avatar URL preserved, got %q", u.AvatarURL)
	}

	// Legacy user must have been moved aside
	moved, err := store.GetUserByID("legacy-local-1")
	if err != nil {
		t.Fatalf("get legacy: %v", err)
	}
	if moved.Email == "real@frisbeesbp.ru" {
		t.Fatalf("legacy email was not freed")
	}
}

func TestJWKSValidator_ValidateAdminSignature(t *testing.T) {
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("rsa key: %v", err)
	}

	v := &JWKSValidator{
		primaryURL: "https://auth.example/jwks.json",
		keys:       map[string]*rsa.PublicKey{"frisbee-oauth-default": &priv.PublicKey},
		fetchedAt:  time.Now(),
		ttl:        5 * time.Minute,
	}

	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub":  "user-123",
		"role": "admin",
		"typ":  "admin-sig",
		"amr":  "mtls",
		"exp":  time.Now().Add(2 * time.Hour).Unix(),
	})
	tok.Header["kid"] = "frisbee-oauth-default"
	raw, err := tok.SignedString(priv)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	claims, err := v.ValidateAdminSignature(context.Background(), raw)
	if err != nil {
		t.Fatalf("ValidateAdminSignature failed: %v", err)
	}
	if claims.Sub != "user-123" || claims.AMR != "mtls" {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	// Wrong typ must fail
	badTok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub":  "user-123",
		"role": "admin",
		"typ":  "access",
		"exp":  time.Now().Add(2 * time.Hour).Unix(),
	})
	badTok.Header["kid"] = "frisbee-oauth-default"
	badRaw, _ := badTok.SignedString(priv)
	if _, err := v.ValidateAdminSignature(context.Background(), badRaw); err == nil {
		t.Fatalf("expected error for non-admin-sig typ")
	}
}
