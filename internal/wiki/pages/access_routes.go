package pages

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/perber/wiki/internal/core/access"
	"github.com/perber/wiki/internal/core/tree"
	authmw "github.com/perber/wiki/internal/http/middleware/auth"
)

func (r *Routes) findNodeByID(id string) *tree.PageNode {
	if r.treeService == nil || strings.TrimSpace(id) == "" {
		return nil
	}
	root := r.treeService.GetTree()
	if root == nil {
		return nil
	}
	if id == "root" {
		return root
	}
	return findNodeRecursive(root, id)
}

func findNodeRecursive(node *tree.PageNode, id string) *tree.PageNode {
	if node == nil {
		return nil
	}
	if node.ID == id {
		return node
	}
	for _, ch := range node.Children {
		if found := findNodeRecursive(ch, id); found != nil {
			return found
		}
	}
	return nil
}

func (r *Routes) canReadNode(c *gin.Context, node *tree.PageNode) bool {
	if !r.aclEnabled {
		return true
	}
	return access.CanRead(authmw.TryGetUser(c), node)
}

func (r *Routes) requireEditPermission(paramName string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !r.aclEnabled {
			authmw.RequireEditorOrAdmin()(c)
			return
		}
		user := authmw.TryGetUser(c)
		if user == nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Authentication required"})
			return
		}
		if access.IsAdmin(user) {
			c.Next()
			return
		}
		targetID := strings.TrimSpace(c.Param(paramName))
		if targetID == "" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Admin privileges required"})
			return
		}
		node := r.findNodeByID(targetID)
		if node == nil || !access.CanEdit(user, node) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Edit permission required for this page"})
			return
		}
		c.Next()
	}
}

func (r *Routes) handleSetAccess(c *gin.Context) {
	id := strings.TrimSpace(c.Param("id"))
	var req struct {
		Visibility     string   `json:"visibility"`
		AllowedUsers   []string `json:"allowedUsers"`
		AllowedEditors []string `json:"allowedEditors"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondWithPageStatusError(c, http.StatusBadRequest, ErrCodePageInvalidRequest, errInvalidRequestUserMsg, errInvalidRequestLogMsg)
		return
	}

	page, err := r.treeService.SetAccess(id, req.Visibility, req.AllowedUsers, req.AllowedEditors)
	if err != nil {
		respondWithPageError(c, err)
		return
	}
	r.respondPage(c, http.StatusOK, page)
}

func (r *Routes) handleSetAppearance(c *gin.Context) {
	id := strings.TrimSpace(c.Param("id"))
	var req struct {
		Icon  string `json:"icon"`
		Color string `json:"color"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondWithPageStatusError(c, http.StatusBadRequest, ErrCodePageInvalidRequest, errInvalidRequestUserMsg, errInvalidRequestLogMsg)
		return
	}

	page, err := r.treeService.SetAppearance(id, req.Icon, req.Color)
	if err != nil {
		respondWithPageError(c, err)
		return
	}
	r.respondPage(c, http.StatusOK, page)
}
