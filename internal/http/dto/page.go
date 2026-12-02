// Package dto contains the HTTP response types and mapping functions shared
// across all domain route registrars. It must NOT import internal/wiki to
// avoid circular dependencies.
package dto

import (
	"strings"
	"time"

	"github.com/perber/wiki/internal/core/access"
	"github.com/perber/wiki/internal/core/auth"
	"github.com/perber/wiki/internal/core/tree"
)

// NodeMetadata contains authorship and timestamp information for a page node.
type NodeMetadata struct {
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
	CreatorID    string `json:"creatorId"`
	LastAuthorID string `json:"lastAuthorId"`

	Creator    *UserLabel `json:"creator,omitempty"`
	LastAuthor *UserLabel `json:"lastAuthor,omitempty"`
}

// Node is the HTTP representation of a page tree node.
type Node struct {
	ID                  string            `json:"id"`
	Title               string            `json:"title"`
	Slug                string            `json:"slug"`
	Path                string            `json:"path"`
	Version             string            `json:"version"`
	Position            int               `json:"position"`
	Kind                tree.NodeKind     `json:"kind"`
	Children            []*Node           `json:"children"`
	Metadata            NodeMetadata      `json:"metadata"`
	Pinned              bool              `json:"pinned,omitempty"`
	Icon                string            `json:"icon,omitempty"`
	Color               string            `json:"color,omitempty"`
	Visibility          access.Visibility `json:"visibility,omitempty"`
	EffectiveVisibility access.Visibility `json:"effectiveVisibility,omitempty"`
	Readable            bool              `json:"readable"`
	CanEdit             bool              `json:"canEdit"`
	AllowedUsers        []string          `json:"allowedUsers,omitempty"`
	AllowedEditors      []string          `json:"allowedEditors,omitempty"`
}

// Page is the HTTP representation of a full page (node + content).
type Page struct {
	*Node
	Content    string            `json:"content"`
	Path       string            `json:"path"`
	Tags       []string          `json:"tags"`
	Properties map[string]string `json:"properties"`
}

// ToAPIPage converts a tree.Page to its HTTP representation.
func ToAPIPage(p *tree.Page, userResolver *auth.UserResolver) *Page {
	return &Page{
		Node:       ToAPINode(p.PageNode, "", userResolver),
		Content:    p.Content,
		Path:       BuildPathFromNode(p.PageNode),
		Tags:       []string{},
		Properties: map[string]string{},
	}
}

// ToAPIPageWithDepth converts a tree.Page with a depth-limited node tree.
func ToAPIPageWithDepth(p *tree.Page, userResolver *auth.UserResolver, depth int) *Page {
	return &Page{
		Node:       ToAPINodeWithDepth(p.PageNode, "", userResolver, depth),
		Content:    p.Content,
		Path:       BuildPathFromNode(p.PageNode),
		Tags:       []string{},
		Properties: map[string]string{},
	}
}

// BuildPathFromNode builds the slash-separated path string from a node.
func BuildPathFromNode(node *tree.PageNode) string {
	var parts []string
	current := node
	for current != nil && current.Slug != "root" {
		parts = append([]string{current.Slug}, parts...)
		current = current.Parent
	}
	return strings.Join(parts, "/")
}

// ToAPINode recursively converts a tree.PageNode to its HTTP representation.
func ToAPINode(node *tree.PageNode, parentPath string, userResolver *auth.UserResolver) *Node {
	path := node.Slug
	if node.Slug == "root" {
		path = ""
	}
	if node.Slug != "root" && parentPath != "" {
		path = parentPath + "/" + node.Slug
	}

	apiNode := &Node{
		ID:                  node.ID,
		Title:               node.Title,
		Slug:                node.Slug,
		Path:                path,
		Version:             node.Version(),
		Position:            node.Position,
		Kind:                node.Kind,
		Pinned:              node.Pinned,
		Icon:                node.Icon,
		Color:               node.Color,
		EffectiveVisibility: access.EffectiveVisibility(node),
		Readable:            true,
		Metadata: NodeMetadata{
			CreatedAt:    node.Metadata.CreatedAt.Format(time.RFC3339),
			UpdatedAt:    node.Metadata.UpdatedAt.Format(time.RFC3339),
			CreatorID:    node.Metadata.CreatorID,
			LastAuthorID: node.Metadata.LastAuthorID,
			Creator:      ResolveUserLabel(userResolver, node.Metadata.CreatorID),
			LastAuthor:   ResolveUserLabel(userResolver, node.Metadata.LastAuthorID),
		},
	}

	for _, child := range node.Children {
		apiNode.Children = append(apiNode.Children, ToAPINode(child, path, userResolver))
	}

	return apiNode
}

// ToAPINodeForUser converts a tree.PageNode to its caller-scoped HTTP representation,
// filtering out unreadable subtrees and annotating readable/canEdit/visibility/ACL fields.
func ToAPINodeForUser(node *tree.PageNode, parentPath string, userResolver *auth.UserResolver, user *auth.User, filterUnreadable bool) *Node {
	if node == nil {
		return nil
	}
	path := node.Slug
	if node.Slug == "root" {
		path = ""
	}
	if node.Slug != "root" && parentPath != "" {
		path = parentPath + "/" + node.Slug
	}

	admin := access.IsAdmin(user)
	readable := !filterUnreadable || access.CanRead(user, node)
	canEdit := access.CanEdit(user, node)

	children := make([]*Node, 0, len(node.Children))
	for _, child := range node.Children {
		if converted := ToAPINodeForUser(child, path, userResolver, user, filterUnreadable); converted != nil {
			children = append(children, converted)
		}
	}

	if filterUnreadable && node.ID != "root" && !readable && len(children) == 0 {
		return nil
	}

	apiNode := &Node{
		ID:                  node.ID,
		Title:               node.Title,
		Slug:                node.Slug,
		Path:                path,
		Version:             node.Version(),
		Position:            node.Position,
		Kind:                node.Kind,
		Pinned:              readable && node.Pinned,
		Icon:                node.Icon,
		Color:               node.Color,
		EffectiveVisibility: access.EffectiveVisibility(node),
		Readable:            readable,
		CanEdit:             canEdit,
		Children:            children,
	}
	if readable {
		apiNode.Metadata = NodeMetadata{
			CreatedAt:    node.Metadata.CreatedAt.Format(time.RFC3339),
			UpdatedAt:    node.Metadata.UpdatedAt.Format(time.RFC3339),
			CreatorID:    node.Metadata.CreatorID,
			LastAuthorID: node.Metadata.LastAuthorID,
			Creator:      ResolveUserLabel(userResolver, node.Metadata.CreatorID),
			LastAuthor:   ResolveUserLabel(userResolver, node.Metadata.LastAuthorID),
		}
	}
	if admin {
		apiNode.Visibility = access.NormalizeVisibility(node.Visibility)
		apiNode.AllowedUsers = node.AllowedUsers
		apiNode.AllowedEditors = node.AllowedEditors
	}

	return apiNode
}

// ToAPIPageForUser converts a tree.Page with caller-scoped access annotations.
func ToAPIPageForUser(p *tree.Page, userResolver *auth.UserResolver, user *auth.User, filterUnreadable bool) *Page {
	nodeDTO := ToAPINodeForUser(p.PageNode, BuildParentPathFromNode(p.PageNode), userResolver, user, filterUnreadable)
	if nodeDTO == nil {
		nodeDTO = ToAPINode(p.PageNode, BuildParentPathFromNode(p.PageNode), userResolver)
	}
	return &Page{
		Node:       nodeDTO,
		Content:    p.Content,
		Path:       BuildPathFromNode(p.PageNode),
		Tags:       []string{},
		Properties: map[string]string{},
	}
}

func BuildParentPathFromNode(node *tree.PageNode) string {
	if node == nil || node.Parent == nil || node.Parent.Slug == "root" {
		return ""
	}
	return BuildPathFromNode(node.Parent)
}

// pruneNodeDepth limits the node tree to the given depth.
// depth == 0 → drop all children; depth < 0 → unlimited.
func pruneNodeDepth(n *Node, depth int) {
	if n == nil {
		return
	}
	if depth == 0 {
		n.Children = nil
		return
	}
	if depth < 0 {
		return
	}
	for _, child := range n.Children {
		pruneNodeDepth(child, depth-1)
	}
}

// ToAPINodeWithDepth converts a node with depth limiting.
func ToAPINodeWithDepth(node *tree.PageNode, parentPath string, userResolver *auth.UserResolver, depth int) *Node {
	apiNode := ToAPINode(node, parentPath, userResolver)
	if depth < 0 {
		return apiNode
	}
	pruneNodeDepth(apiNode, depth)
	return apiNode
}
