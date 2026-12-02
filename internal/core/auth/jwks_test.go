package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestJWKSValidator_ValidExpiredAndBanned(t *testing.T) {
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		doc := jwksResponse{
			Keys: []jwkKey{{
				Kty: "RSA",
				Kid: "frisbee-oauth-default",
				Alg: "RS256",
				Use: "sig",
				N:   base64.RawURLEncoding.EncodeToString(priv.PublicKey.N.Bytes()),
				E:   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(priv.PublicKey.E)).Bytes()),
			}},
		}
		_ = json.NewEncoder(w).Encode(doc)
	}))
	defer srv.Close()

	sign := func(claims jwt.MapClaims) string {
		tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
		tok.Header["kid"] = "frisbee-oauth-default"
		signed, err := tok.SignedString(priv)
		if err != nil {
			t.Fatalf("sign token: %v", err)
		}
		return signed
	}

	validator := NewJWKSValidator(srv.URL, "")

	validTok := sign(jwt.MapClaims{
		"sub":      "11111111-1111-1111-1111-111111111111",
		"role":     "admin",
		"username": "shtormx",
		"email":    "admin@frisbeesbp.ru",
		"exp":      time.Now().Add(time.Hour).Unix(),
	})
	claims, err := validator.ValidateToken(context.Background(), validTok)
	if err != nil {
		t.Fatalf("expected valid token, got error: %v", err)
	}
	if claims.Sub != "11111111-1111-1111-1111-111111111111" || claims.Role != "admin" || claims.Username != "shtormx" {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	bannedTok := sign(jwt.MapClaims{
		"sub":       "22222222-2222-2222-2222-222222222222",
		"role":      "user",
		"is_banned": true,
		"exp":       time.Now().Add(time.Hour).Unix(),
	})
	if _, err := validator.ValidateToken(context.Background(), bannedTok); !errors.Is(err, ErrOAuthUserBanned) {
		t.Fatalf("expected ErrOAuthUserBanned, got %v", err)
	}

	expiredTok := sign(jwt.MapClaims{
		"sub": "33333333-3333-3333-3333-333333333333",
		"exp": time.Now().Add(-time.Minute).Unix(),
	})
	if _, err := validator.ValidateToken(context.Background(), expiredTok); !errors.Is(err, ErrOAuthTokenInvalid) {
		t.Fatalf("expected ErrOAuthTokenInvalid for expired token, got %v", err)
	}
}
