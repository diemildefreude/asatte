import React, { useEffect, useRef, useState } from 'react';
import { router, useRemember } from '@inertiajs/react';
import Layout from '../Components/layout/Layout';
import AutoloadTilesContainer from '../Components/common/AutoloadTilesContainer';
import LoadItems from '../Components/common/LoadItems';
import UserCircle from '../Components/common/UserCircle';
import '../Components/common/Users.css';
import { getScreenSize, monitorScreenSize, Category, FetchOrder } from '../utils/helpers';
import PageHead from '../Components/layout/PageHead';

const USERS_PER_PAGE = 100;

function getResultCount(results)
{
    if (!results) return 0;
    if (typeof results.total === 'number') return results.total;
    if (Array.isArray(results.data)) return results.data.length;
    if (Array.isArray(results)) return results.length;
    return 0;
}

function getDefaultTab()
{
    if (typeof window !== 'undefined')
    {
        const params = new URLSearchParams(window.location.search);
        if (params.has('users_page')) return 'users';
    }
    return 'posts';
}

function SearchResults({ searchTerm = '', searchPosts = [], searchUsers = [] })
{
    const [screenSize, setScreenSize] = useState(getScreenSize());

    useEffect(() =>
    {
        return monitorScreenSize(setScreenSize);
    }, []);

    const postsCount = getResultCount(searchPosts);
    const usersCount = getResultCount(searchUsers);
    const hasPosts = postsCount > 0;
    const hasUsers = usersCount > 0;
    const hasBoth = hasPosts && hasUsers;

    const [activeTab, setActiveTab] = useRemember(getDefaultTab(), 'searchTab');
    const prevSearchTermRef = useRef(searchTerm);

    useEffect(() =>
    {
        if (prevSearchTermRef.current !== searchTerm)
        {
            prevSearchTermRef.current = searchTerm;
            const restored = router.restore('searchTab');
            setActiveTab(restored !== undefined ? restored : getDefaultTab());
        }
    }, [searchTerm, setActiveTab]);

    const showPosts = hasBoth ? activeTab === 'posts' : hasPosts;
    const showUsers = hasBoth ? activeTab === 'users' : hasUsers;

    return (
        <>
            <PageHead title="Search Results" />
            <div className="page-section">
                <h1 className={hasBoth ? 'padded centered-content top-2rem' : 'padded centered-content'}>
                    {
                        searchTerm 
                        ? `search results for "${searchTerm}"` 
                        : "Please enter a search term."
                    }
                </h1>
                {hasBoth && (
                    <div className="centered-content bottom-1rem horizontal-buttons-container">
                        <button
                            type="button"
                            className={`button-link${activeTab === 'posts' ? ' bold' : ''}`}
                            aria-pressed={activeTab === 'posts'}
                            onClick={() => setActiveTab('posts')}
                        >
                            {activeTab === 'posts' ? 'posts' : <span>posts</span>}
                        </button>
                        <button
                            type="button"
                            className={`button-link${activeTab === 'users' ? ' bold' : ''}`}
                            aria-pressed={activeTab === 'users'}
                            onClick={() => setActiveTab('users')}
                        >
                            {activeTab === 'users' ? 'users' : <span>users</span>}
                        </button>
                    </div>
                )}
                {showPosts && (
                    <AutoloadTilesContainer 
                        key={searchTerm}
                        screenSize={screenSize} 
                        category={Category.Archive}
                        fetchOrder={FetchOrder.Descending}
                        searchTerm={searchTerm}
                        initialPosts={searchPosts}
                        isSearch={true}
                        partialProp={'searchPosts'}
                    />
                )}
                {showUsers && (
                    <LoadItems
                        key={searchTerm}
                        isFullPage={true}
                        partialProp="searchUsers"
                        pageParam="users_page"
                        renderMethod={(u) => ({ user: u })}
                        Component={UserCircle}
                        itemString="users"
                        fetchAmount={USERS_PER_PAGE}
                        classes="side-padded"
                    />
                )}
                {!hasPosts && !hasUsers && searchTerm && (
                    <p className="centered-content padding-1rem">no results found.</p>
                )}
            </div>
        </>
    );
}


SearchResults.layout = page => <Layout>{page}</Layout>;
export default SearchResults;