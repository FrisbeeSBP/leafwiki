package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	coreauth "github.com/perber/wiki/internal/core/auth"
	httpinternal "github.com/perber/wiki/internal/http"
	"github.com/perber/wiki/internal/http/middleware/utils"
)

const oauthAccessCookieName = "leafwiki_oauth_token"

func enrichOAuthClaimsFromUserInfo(ctx context.Context, opts httpinternal.RouterOptions, rawToken string, claims *coreauth.OAuthClaims) {
	apiBase := strings.TrimRight(opts.OAuthAPIURL, "/")
	if apiBase == "" {
		apiBase = strings.TrimRight(opts.OAuthURL, "/")
	}
	if apiBase == "" || rawToken == "" || claims == nil {
		return
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiBase+"/api/auth/userinfo", nil)
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+rawToken)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return
	}
	var info struct {
		Name              string `json:"name"`
		PreferredUsername string `json:"preferred_username"`
		Username          string `json:"username"`
		Email             string `json:"email"`
		Picture           string `json:"picture"`
		AvatarURL         string `json:"avatar_url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return
	}
	if n := strings.TrimSpace(info.Name); n != "" {
		claims.Name = n
	}
	if u := strings.TrimSpace(info.Username); u != "" {
		claims.Username = u
	} else if pu := strings.TrimSpace(info.PreferredUsername); pu != "" {
		claims.Username = pu
	}
	if e := strings.TrimSpace(info.Email); e != "" {
		claims.Email = e
	}
	if a := strings.TrimSpace(info.AvatarURL); a != "" {
		claims.AvatarURL = a
	} else if p := strings.TrimSpace(info.Picture); p != "" {
		claims.AvatarURL = p
	}
}

func (r *Routes) handleOAuthExchange(rctx httpinternal.RouterContext) gin.HandlerFunc {
	return func(c *gin.Context) {
		opts := rctx.Opts
		if !opts.OAuthEnabled || opts.OAuthValidator == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "OAuth is not enabled"})
			return
		}

		var rawToken string
		if authHeader := strings.TrimSpace(c.GetHeader("Authorization")); strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
			rawToken = strings.TrimSpace(authHeader[7:])
		}
		if rawToken == "" {
			var body struct {
				AccessToken string `json:"accessToken"`
			}
			if err := c.ShouldBindJSON(&body); err == nil {
				rawToken = strings.TrimSpace(body.AccessToken)
			}
		}
		if rawToken == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Missing OAuth access token"})
			return
		}

		claims, err := opts.OAuthValidator.ValidateToken(c.Request.Context(), rawToken)
		if err != nil {
			if errors.Is(err, coreauth.ErrOAuthUserBanned) {
				c.JSON(http.StatusForbidden, gin.H{"error": "Пользователь заблокирован", "is_banned": true})
				return
			}
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid OAuth token"})
			return
		}

		// Always refresh profile claims via OpenID Connect /api/auth/userinfo when available
		// so updated names, usernames, emails and avatars propagate immediately.
		enrichOAuthClaimsFromUserInfo(c.Request.Context(), opts, rawToken, claims)
		if claims.AvatarURL != "" && strings.HasPrefix(claims.AvatarURL, "/") {
			if base := strings.TrimRight(opts.OAuthURL, "/"); base != "" {
				claims.AvatarURL = base + claims.AvatarURL
			}
		}

		out, err := r.authService.LoginWithOAuthClaims(claims)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create session from OAuth claims"})
			return
		}
		if r.userResolver != nil {
			_ = r.userResolver.Reload()
		}

		if _, err := rctx.CSRFCookie.Issue(c); err != nil {
			writeAuthCookieError(c, err, httpsRequiredUserMsg, errFailedToIssueCSRFCookie, "failed to issue oauth CSRF cookie")
			return
		}
		if err := rctx.AuthCookies.Set(c, out.Token, out.RefreshToken); err != nil {
			if errors.Is(err, utils.ErrHTTPSRequired) {
				respondWithAuthStatusError(c, http.StatusBadRequest, ErrCodeAuthCookieFailed, httpsRequiredUserMsg, httpsRequiredLogMsg)
				return
			}
			respondWithAuthStatusError(c, http.StatusBadRequest, ErrCodeAuthCookieFailed, "Failed to set authentication cookies", "failed to set oauth cookies")
			return
		}

		// Store OAuth access token in HttpOnly cookie so admin user search proxy can call Frisbee OAuth API.
		secure := !opts.AllowInsecure
		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie(oauthAccessCookieName, rawToken, 86400, "/", "", secure, true)

		c.JSON(http.StatusOK, gin.H{
			"message":              "OAuth login successful",
			"user":                 out.User,
			"accessTokenExpiresAt": out.AccessTokenExpiresAt,
		})
	}
}

func (r *Routes) handleOAuthSync(rctx httpinternal.RouterContext) gin.HandlerFunc {
	return func(c *gin.Context) {
		opts := rctx.Opts
		if !opts.OAuthEnabled || opts.OAuthValidator == nil {
			c.JSON(http.StatusOK, gin.H{"synced": false})
			return
		}

		rawToken, err := c.Cookie(oauthAccessCookieName)
		rawToken = strings.TrimSpace(rawToken)
		if err != nil || rawToken == "" {
			c.JSON(http.StatusOK, gin.H{"synced": false})
			return
		}

		claims, err := opts.OAuthValidator.ValidateToken(c.Request.Context(), rawToken)
		if err != nil {
			if errors.Is(err, coreauth.ErrOAuthUserBanned) {
				c.JSON(http.StatusForbidden, gin.H{"error": "Пользователь заблокирован", "is_banned": true})
				return
			}
			c.JSON(http.StatusOK, gin.H{"synced": false})
			return
		}

		enrichOAuthClaimsFromUserInfo(c.Request.Context(), opts, rawToken, claims)
		if claims.AvatarURL != "" && strings.HasPrefix(claims.AvatarURL, "/") {
			if base := strings.TrimRight(opts.OAuthURL, "/"); base != "" {
				claims.AvatarURL = base + claims.AvatarURL
			}
		}

		updated, err := r.authService.UserService().UpsertOAuthUser(claims)
		if err != nil {
			c.JSON(http.StatusOK, gin.H{"synced": false})
			return
		}
		if r.userResolver != nil {
			_ = r.userResolver.Reload()
		}

		c.JSON(http.StatusOK, gin.H{
			"synced": true,
			"user": coreauth.PublicUser{
				ID:          updated.ID,
				Username:    updated.Username,
				Email:       updated.Email,
				Role:        updated.Role,
				AvatarURL:   updated.AvatarURL,
				TOTPEnabled: updated.TOTPEnabled,
			},
		})
	}
}

func (r *Routes) handleOAuthUsersProxy(rctx httpinternal.RouterContext) gin.HandlerFunc {
	client := &http.Client{Timeout: 10 * time.Second}
	return func(c *gin.Context) {
		opts := rctx.Opts
		apiBase := strings.TrimRight(opts.OAuthAPIURL, "/")
		if apiBase == "" {
			apiBase = strings.TrimRight(opts.OAuthURL, "/")
		}
		if apiBase == "" {
			// Fallback to local users if OAuth API URL isn't configured
			users, err := r.authService.UserService().GetUsers()
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load users"})
				return
			}
			q := strings.ToLower(strings.TrimSpace(c.Query("search")))
			items := make([]gin.H, 0, len(users))
			for _, u := range users {
				if q != "" && !strings.Contains(strings.ToLower(u.Username), q) && !strings.Contains(strings.ToLower(u.Email), q) && !strings.Contains(strings.ToLower(u.ID), q) {
					continue
				}
				items = append(items, gin.H{"id": u.ID, "username": u.Username, "email": u.Email, "role": u.Role})
			}
			c.JSON(http.StatusOK, gin.H{"items": items, "total": len(items)})
			return
		}

		oauthToken := ""
		if authHeader := strings.TrimSpace(c.GetHeader("X-OAuth-Token")); authHeader != "" {
			oauthToken = authHeader
		} else if cookieToken, err := c.Cookie(oauthAccessCookieName); err == nil {
			oauthToken = strings.TrimSpace(cookieToken)
		}

		// Support bulk resolution by IDs (?ids=uuid1,uuid2)
		if idsParam := strings.TrimSpace(c.Query("ids")); idsParam != "" {
			rawIDs := strings.Split(idsParam, ",")
			ids := make([]string, 0, len(rawIDs))
			for _, id := range rawIDs {
				if s := strings.TrimSpace(id); s != "" {
					ids = append(ids, s)
				}
			}
			payload, _ := json.Marshal(map[string]any{"user_ids": ids})
			req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodPost, apiBase+"/api/users/bulk", bytes.NewReader(payload))
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to build OAuth bulk user request"})
				return
			}
			req.Header.Set("Content-Type", "application/json")
			if oauthToken != "" {
				req.Header.Set("Authorization", "Bearer "+oauthToken)
			}
			if adminSig := strings.TrimSpace(c.GetHeader("X-Admin-Signature")); adminSig != "" {
				req.Header.Set("X-Admin-Signature", adminSig)
			}
			resp, err := client.Do(req)
			if err != nil {
				c.JSON(http.StatusBadGateway, gin.H{"error": "Failed to contact Frisbee OAuth API"})
				return
			}
			defer func() { _ = resp.Body.Close() }()
			bodyBytes, _ := io.ReadAll(resp.Body)
			c.Data(resp.StatusCode, "application/json", bodyBytes)
			return
		}

		q := url.Values{}
		if search := strings.TrimSpace(c.Query("search")); search != "" {
			q.Set("q", search)
		}
		q.Set("limit", "25")
		targetURL := apiBase + "/api/users/?" + q.Encode()
		req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, targetURL, nil)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to build OAuth user search request"})
			return
		}
		if oauthToken != "" {
			req.Header.Set("Authorization", "Bearer "+oauthToken)
		}
		if adminSig := strings.TrimSpace(c.GetHeader("X-Admin-Signature")); adminSig != "" {
			req.Header.Set("X-Admin-Signature", adminSig)
		}
		resp, err := client.Do(req)
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "Failed to contact Frisbee OAuth API"})
			return
		}
		defer func() { _ = resp.Body.Close() }()
		bodyBytes, _ := io.ReadAll(resp.Body)
		c.Data(resp.StatusCode, "application/json", bodyBytes)
	}
}
