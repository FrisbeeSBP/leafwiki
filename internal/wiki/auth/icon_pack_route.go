package auth

import (
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	defaultIconPackURL = "https://app.frisbeesbp.ru/api/files/8350c313-a84e-4eb9-be75-149496c1c73d/download/phosphor-icons.json"
	iconPackCacheTTL   = 24 * time.Hour
	iconPackMaxBytes   = 15 << 20 // 15 MiB safety cap
)

var iconPackCache struct {
	mu        sync.RWMutex
	data      []byte
	fetchedAt time.Time
}

func resolveIconPackURL() string {
	if raw := strings.TrimSpace(os.Getenv("LEAFWIKI_ICON_PACK_URL")); raw != "" {
		return raw
	}
	return defaultIconPackURL
}

func (r *Routes) handleIconPack(c *gin.Context) {
	iconPackCache.mu.RLock()
	if len(iconPackCache.data) > 0 && time.Since(iconPackCache.fetchedAt) < iconPackCacheTTL {
		payload := iconPackCache.data
		iconPackCache.mu.RUnlock()
		c.Header("Cache-Control", "public, max-age=86400")
		c.Data(http.StatusOK, "application/json; charset=utf-8", payload)
		return
	}
	iconPackCache.mu.RUnlock()

	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, resolveIconPackURL(), nil)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed to build icon pack request"})
		return
	}
	resp, err := client.Do(req)
	if err != nil {
		// Serve stale cache if available
		iconPackCache.mu.RLock()
		stale := iconPackCache.data
		iconPackCache.mu.RUnlock()
		if len(stale) > 0 {
			c.Header("Cache-Control", "public, max-age=3600")
			c.Data(http.StatusOK, "application/json; charset=utf-8", stale)
			return
		}
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed to fetch icon pack"})
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		c.JSON(http.StatusBadGateway, gin.H{"error": "upstream icon pack returned non-200"})
		return
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, iconPackMaxBytes))
	if err != nil || len(body) == 0 {
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed to read icon pack"})
		return
	}

	iconPackCache.mu.Lock()
	iconPackCache.data = body
	iconPackCache.fetchedAt = time.Now()
	iconPackCache.mu.Unlock()

	c.Header("Cache-Control", "public, max-age=86400")
	c.Data(http.StatusOK, "application/json; charset=utf-8", body)
}
