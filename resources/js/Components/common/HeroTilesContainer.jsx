import React from 'react';
import './TilesContainer.css';
import Tile from './Tile';
import { ScreenSize } from '../../utils/helpers';

export const HERO_GRID_POST_COUNTS = {
    [ScreenSize.Nothing]: 0,
    [ScreenSize.Narrow]: 5,
    [ScreenSize.Small]: 6,
    [ScreenSize.Mid]: 8,
    [ScreenSize.Wide]: 11,
};

export function getHeroPostCount(screenSize) {
    return HERO_GRID_POST_COUNTS[screenSize] ?? 0;
}

function HeroTilesContainer({ screenSize, posts = null, initialPosts = null })
{
    const sourcePosts = Array.isArray(posts)
        ? posts
        : (Array.isArray(initialPosts) ? initialPosts : []);
    const heroCount = getHeroPostCount(screenSize);
    const postsToDisplay = sourcePosts.length > 0 ? sourcePosts.slice(0, heroCount) : [];

    return (
        <div className="tiles-container first-row-taller">
        {
            postsToDisplay.length > 0 ?
            (
                postsToDisplay.map((post, index) =>
                {
                    return <Tile post={post} key={post.id} size={index < 2 ? "large" : "small"}/>
                })
            ) :
            (
                <p className="loading">loading posts...</p>
            )
        }
        </div>
    );
}

export default HeroTilesContainer;