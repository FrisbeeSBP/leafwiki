package access

import (
	"slices"
	"strings"

	"github.com/perber/wiki/internal/core/auth"
	"github.com/perber/wiki/internal/core/tree"
)

type Visibility string

const (
	VisibilityInherit Visibility = "inherit"
	VisibilityPublic  Visibility = "public"
	VisibilityPrivate Visibility = "private"
)

// NormalizeVisibility converts empty or unknown values to VisibilityInherit.
func NormalizeVisibility(raw string) Visibility {
	switch strings.TrimSpace(raw) {
	case string(VisibilityPublic):
		return VisibilityPublic
	case string(VisibilityPrivate):
		return VisibilityPrivate
	default:
		return VisibilityInherit
	}
}

// EffectiveVisibility resolves a node's effective visibility by walking upward
// until the first explicit "public" or "private" override. If every node on
// the path to root is "inherit", the default is VisibilityPublic (root is public).
func EffectiveVisibility(node *tree.PageNode) Visibility {
	for cur := node; cur != nil; cur = cur.Parent {
		if cur.ID == "root" {
			break
		}
		switch NormalizeVisibility(cur.Visibility) {
		case VisibilityPublic:
			return VisibilityPublic
		case VisibilityPrivate:
			return VisibilityPrivate
		}
	}
	return VisibilityPublic
}

// IsAdmin returns true when the caller is an authenticated admin.
func IsAdmin(user *auth.User) bool {
	return user != nil && user.HasRole(auth.RoleAdmin)
}

// CanEdit reports whether user may edit node (or create children under node
// when node is a section). Admins can always edit; non-admins can edit if
// their user.ID appears in AllowedEditors on node or an inherited ancestor.
// An explicit visibility=="private" on node (or a closer ancestor) acts as a
// restriction boundary so parent folder editors cannot bypass a locked-down child.
func CanEdit(user *auth.User, node *tree.PageNode) bool {
	if user == nil || node == nil {
		return false
	}
	if IsAdmin(user) {
		return true
	}
	if node.ID == "root" {
		return false
	}

	for cur := node; cur != nil; cur = cur.Parent {
		if cur.ID == "root" {
			break
		}
		if slices.Contains(cur.AllowedEditors, user.ID) {
			return true
		}
		if NormalizeVisibility(cur.Visibility) == VisibilityPrivate {
			break
		}
	}
	return false
}

// CanRead reports whether user (which may be nil for anonymous guests) may
// read node's content and assets.
func CanRead(user *auth.User, node *tree.PageNode) bool {
	if node == nil {
		return false
	}
	if IsAdmin(user) {
		return true
	}
	if node.ID == "root" {
		return true
	}
	if CanEdit(user, node) {
		return true
	}
	if EffectiveVisibility(node) == VisibilityPublic {
		return true
	}
	if user == nil {
		return false
	}

	for cur := node; cur != nil; cur = cur.Parent {
		if cur.ID == "root" {
			break
		}
		if slices.Contains(cur.AllowedUsers, user.ID) || slices.Contains(cur.AllowedEditors, user.ID) {
			return true
		}
		if NormalizeVisibility(cur.Visibility) == VisibilityPrivate {
			break
		}
	}
	return false
}

// FilteredNode is a tree projection filtered for a specific caller, carrying
// visibility, icon/color appearance, and per-node readability/editability.
type FilteredNode struct {
	ID                  string          `json:"id"`
	Title               string          `json:"title"`
	Slug                string          `json:"slug"`
	Children            []*FilteredNode `json:"children"`
	Position            int             `json:"position"`
	Pinned              bool            `json:"pinned,omitempty"`
	Kind                tree.NodeKind   `json:"kind"`
	Metadata            tree.PageMetadata `json:"metadata"`
	Icon                string          `json:"icon,omitempty"`
	Color               string          `json:"color,omitempty"`
	Visibility          Visibility      `json:"visibility,omitempty"`
	EffectiveVisibility Visibility      `json:"effectiveVisibility"`
	Readable            bool            `json:"readable"`
	CanEdit             bool            `json:"canEdit"`
	AllowedUsers        []string        `json:"allowedUsers,omitempty"`
	AllowedEditors      []string        `json:"allowedEditors,omitempty"`
}

// FilterTree builds a caller-scoped copy of root. Nodes that are unreadable
// and have no readable descendants are omitted. An unreadable parent section
// that has at least one readable descendant is kept as a structural wrapper
// with Readable=false so visitors can navigate to public/granted child pages.
func FilterTree(user *auth.User, root *tree.PageNode) *FilteredNode {
	if root == nil {
		return nil
	}
	admin := IsAdmin(user)
	out := &FilteredNode{
		ID:                  root.ID,
		Title:               root.Title,
		Slug:                root.Slug,
		Position:            root.Position,
		Kind:                root.Kind,
		Metadata:            root.Metadata,
		EffectiveVisibility: VisibilityPrivate,
		Readable:            true,
		CanEdit:             admin,
		Children:            make([]*FilteredNode, 0, len(root.Children)),
	}
	for _, ch := range root.Children {
		if filtered := filterSubtree(user, admin, ch); filtered != nil {
			out.Children = append(out.Children, filtered)
		}
	}
	return out
}

func filterSubtree(user *auth.User, admin bool, node *tree.PageNode) *FilteredNode {
	if node == nil {
		return nil
	}
	readable := CanRead(user, node)
	editable := CanEdit(user, node)

	children := make([]*FilteredNode, 0, len(node.Children))
	for _, ch := range node.Children {
		if filtered := filterSubtree(user, admin, ch); filtered != nil {
			children = append(children, filtered)
		}
	}

	if !readable && len(children) == 0 {
		return nil
	}

	fn := &FilteredNode{
		ID:                  node.ID,
		Title:               node.Title,
		Slug:                node.Slug,
		Position:            node.Position,
		Pinned:              readable && node.Pinned,
		Kind:                node.Kind,
		Icon:                node.Icon,
		Color:               node.Color,
		EffectiveVisibility: EffectiveVisibility(node),
		Readable:            readable,
		CanEdit:             editable,
		Children:            children,
	}
	if readable {
		fn.Metadata = node.Metadata
	}
	if admin {
		fn.Visibility = NormalizeVisibility(node.Visibility)
		fn.AllowedUsers = node.AllowedUsers
		fn.AllowedEditors = node.AllowedEditors
	}
	return fn
}
