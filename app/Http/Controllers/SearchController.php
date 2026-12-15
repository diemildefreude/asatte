<?php

namespace App\Http\Controllers;

use App\Models\Post;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;

class SearchController extends Controller
{
    public function search(Request $request)
    {
        $searchTerm = $request->query('q', '');
        $trimmedTerm = trim($searchTerm);
        if (strlen($trimmedTerm) < 2) {
            return Inertia::render('SearchResults', [
                'searchTerm' => $searchTerm,
                'searchPosts' => [],
                'searchUsers' => [],
            ]);
        }

        $likeTerm = "%{$trimmedTerm}%";
        $postsAmount = 12;
        $postsPage = intval($request->query('page', 1));
        $usersAmount = 100;
        $usersPage = intval($request->query('users_page', 1));

        $tileColumns = array_map(fn ($column) => "posts.{$column}", Post::TILE_COLUMNS);

        $posts = fn () => Post::select($tileColumns)
            ->join('users', 'posts.user_id', '=', 'users.id')
            ->with(['user:id,username,avatar,member_type'])
            ->whereNull('users.profile_hidden_at')
            ->where('posts.is_private', false)
            ->where('posts.is_draft', false)
            ->where('posts.is_hidden_by_admin', false)
            ->where(function ($q) use ($likeTerm) {
                $q->where('posts.title', 'LIKE', $likeTerm)
                    ->orWhere('posts.slug', 'LIKE', $likeTerm)
                    ->orWhere('posts.subtitle', 'LIKE', $likeTerm)
                    ->orWhere('users.username', 'LIKE', $likeTerm)
                    ->orWhere('posts.website', 'LIKE', $likeTerm)
                    ->orWhere('posts.statement', 'LIKE', $likeTerm);
            })
            ->orderByRaw(
                "CASE WHEN posts.title LIKE ? THEN 1 WHEN posts.slug LIKE ? THEN 2 WHEN posts.subtitle LIKE ? THEN 3 WHEN users.username LIKE ? THEN 4 WHEN posts.website LIKE ? THEN 5 WHEN posts.statement LIKE ? THEN 6 ELSE 7 END ASC",
                [$likeTerm, $likeTerm, $likeTerm, $likeTerm, $likeTerm, $likeTerm]
            )
            ->orderByDesc('posts.created_at')
            ->orderByDesc('posts.id')
            ->paginate($postsAmount, ['*'], 'page', $postsPage)
            ->withQueryString();

        $users = fn () => User::select('id', 'username', 'avatar')
            ->whereNull('profile_hidden_at')
            ->whereNotNull('username')
            ->where('username', '!=', '')
            ->where(function ($q) use ($likeTerm) {
                $q->where('username', 'LIKE', $likeTerm)
                    ->orWhere('location', 'LIKE', $likeTerm)
                    ->orWhere('websites', 'LIKE', $likeTerm)
                    ->orWhere('bio', 'LIKE', $likeTerm);
            })
            ->orderByRaw(
                "CASE WHEN username LIKE ? THEN 1 WHEN location LIKE ? THEN 2 WHEN websites LIKE ? THEN 3 WHEN bio LIKE ? THEN 4 ELSE 5 END ASC",
                [$likeTerm, $likeTerm, $likeTerm, $likeTerm]
            )
            ->orderBy('username', 'asc')
            ->paginate($usersAmount, ['*'], 'users_page', $usersPage)
            ->withQueryString();

        return Inertia::render('SearchResults', [
            'searchTerm' => $searchTerm,
            'searchPosts' => $posts,
            'searchUsers' => $users,
        ]);
    }
}
