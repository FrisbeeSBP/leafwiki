package access

import (
	"testing"

	"github.com/perber/wiki/internal/core/auth"
	"github.com/perber/wiki/internal/core/tree"
)

func buildTestTree() (*tree.PageNode, map[string]*tree.PageNode) {
	root := &tree.PageNode{ID: "root", Slug: "root", Title: "root", Kind: tree.NodeKindSection}

	defaultPrivate := &tree.PageNode{ID: "p-default", Slug: "default", Title: "Default", Kind: tree.NodeKindPage, Parent: root}

	publicFolder := &tree.PageNode{
		ID:             "s-public",
		Slug:           "public",
		Title:          "Public Docs",
		Kind:           tree.NodeKindSection,
		Visibility:     "public",
		AllowedEditors: []string{"editor-1"},
		Parent:         root,
	}
	inheritedInPublic := &tree.PageNode{ID: "p-pub-child", Slug: "guide", Title: "Guide", Kind: tree.NodeKindPage, Parent: publicFolder}
	privateInPublic := &tree.PageNode{
		ID:           "p-priv-in-pub",
		Slug:         "secret",
		Title:        "Secret",
		Kind:         tree.NodeKindPage,
		Visibility:   "private",
		AllowedUsers: []string{"user-2"},
		Parent:       publicFolder,
	}
	publicFolder.Children = []*tree.PageNode{inheritedInPublic, privateInPublic}

	privateFolder := &tree.PageNode{
		ID:             "s-private",
		Slug:           "team",
		Title:          "Team",
		Kind:           tree.NodeKindSection,
		Visibility:     "private",
		AllowedUsers:   []string{"user-1"},
		AllowedEditors: []string{"editor-2"},
		Parent:         root,
	}
	inheritedInPrivate := &tree.PageNode{ID: "p-team-note", Slug: "note", Title: "Note", Kind: tree.NodeKindPage, Parent: privateFolder}
	publicInPrivate := &tree.PageNode{
		ID:         "p-pub-in-priv",
		Slug:       "faq",
		Title:      "Public FAQ",
		Kind:       tree.NodeKindPage,
		Visibility: "public",
		Parent:     privateFolder,
	}
	lockedInPrivate := &tree.PageNode{
		ID:             "p-locked",
		Slug:           "salary",
		Title:          "Salary",
		Kind:           tree.NodeKindPage,
		Visibility:     "private",
		AllowedEditors: []string{"editor-3"},
		Parent:         privateFolder,
	}
	privateFolder.Children = []*tree.PageNode{inheritedInPrivate, publicInPrivate, lockedInPrivate}

	root.Children = []*tree.PageNode{defaultPrivate, publicFolder, privateFolder}
	nodes := map[string]*tree.PageNode{
		"default":     defaultPrivate,
		"pubFolder":   publicFolder,
		"pubChild":    inheritedInPublic,
		"privInPub":   privateInPublic,
		"privFolder":  privateFolder,
		"teamNote":    inheritedInPrivate,
		"pubInPriv":   publicInPrivate,
		"lockedChild": lockedInPrivate,
	}
	return root, nodes
}

func TestAccessMatrix(t *testing.T) {
	root, n := buildTestTree()

	admin := &auth.User{ID: "admin-1", Role: auth.RoleAdmin}
	user1 := &auth.User{ID: "user-1", Role: auth.RoleViewer}
	user2 := &auth.User{ID: "user-2", Role: auth.RoleViewer}
	editor1 := &auth.User{ID: "editor-1", Role: auth.RoleViewer}
	editor2 := &auth.User{ID: "editor-2", Role: auth.RoleViewer}
	editor3 := &auth.User{ID: "editor-3", Role: auth.RoleViewer}
	stranger := &auth.User{ID: "stranger", Role: auth.RoleViewer}

	// Default root is public: guests can read inherited root-level pages, only admin can edit.
	if !CanRead(nil, n["default"]) || !CanRead(stranger, n["default"]) {
		t.Fatal("default root-level page should inherit public root visibility")
	}
	if CanEdit(nil, n["default"]) || CanEdit(stranger, n["default"]) {
		t.Fatal("non-admin must not edit default root-level page")
	}
	if !CanRead(admin, n["default"]) || !CanEdit(admin, n["default"]) {
		t.Fatal("admin must read and edit default page")
	}

	// Public folder & inherited child: readable by guest without login; editable by admin & editor-1.
	if !CanRead(nil, n["pubChild"]) || !CanRead(stranger, n["pubChild"]) {
		t.Fatal("inherited child of public folder must be public")
	}
	if CanEdit(nil, n["pubChild"]) || CanEdit(stranger, n["pubChild"]) {
		t.Fatal("non-editor must not edit public child")
	}
	if !CanEdit(editor1, n["pubChild"]) {
		t.Fatal("folder allowedEditor must inherit edit access on child")
	}

	// Private child inside public folder: highest priority override!
	if CanRead(nil, n["privInPub"]) || CanRead(stranger, n["privInPub"]) {
		t.Fatal("private child inside public folder must not be public")
	}
	if CanEdit(editor1, n["privInPub"]) {
		t.Fatal("parent folder editor must not bypass explicit private child")
	}
	if !CanRead(user2, n["privInPub"]) || CanEdit(user2, n["privInPub"]) {
		t.Fatal("allowedUser on private child must have read-only access")
	}

	// Public child inside private folder: readable by guest, editable by folder editor-2.
	if !CanRead(nil, n["pubInPriv"]) {
		t.Fatal("explicit public child inside private folder must be readable without login")
	}
	if CanRead(nil, n["privFolder"]) || CanRead(nil, n["teamNote"]) {
		t.Fatal("private folder and sibling note must remain private")
	}
	if !CanEdit(editor2, n["pubInPriv"]) || !CanEdit(editor2, n["teamNote"]) || !CanRead(editor2, n["teamNote"]) {
		t.Fatal("folder allowedEditor must have read+edit on folder children")
	}

	// Private child with explicit private boundary inside private folder: excludes parent folder user-1 & editor-2.
	if CanRead(user1, n["lockedChild"]) || CanEdit(editor2, n["lockedChild"]) {
		t.Fatal("explicit private child must isolate from parent folder ACL")
	}
	if !CanEdit(editor3, n["lockedChild"]) || !CanRead(editor3, n["lockedChild"]) {
		t.Fatal("explicit allowedEditor on locked child must have read+edit")
	}

	// FilterTree for anonymous guest: sees default root page, public folder (without privInPub) and structural wrapper for privateFolder containing only pubInPriv.
	guestTree := FilterTree(nil, root)
	if len(guestTree.Children) != 3 {
		t.Fatalf("expected 3 top-level nodes for guest, got %d", len(guestTree.Children))
	}
	if guestTree.Children[0].ID != "p-default" || !guestTree.Children[0].Readable {
		t.Fatalf("unexpected default page projection: %+v", guestTree.Children[0])
	}
	if guestTree.Children[1].ID != "s-public" || len(guestTree.Children[1].Children) != 1 || guestTree.Children[1].Children[0].ID != "p-pub-child" {
		t.Fatalf("unexpected public folder projection: %+v", guestTree.Children[1])
	}
	if guestTree.Children[2].ID != "s-private" || guestTree.Children[2].Readable || len(guestTree.Children[2].Children) != 1 || guestTree.Children[2].Children[0].ID != "p-pub-in-priv" {
		t.Fatalf("unexpected private wrapper projection: %+v", guestTree.Children[2])
	}
}
