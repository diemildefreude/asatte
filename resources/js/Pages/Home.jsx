import PageHead from '../Components/layout/PageHead';
import React, { useState, useEffect } from 'react';
import './Home.css';
import HeroTilesContainer, { getHeroPostCount } from '../Components/common/HeroTilesContainer';
import AutoloadTilesContainer from '../Components/common/AutoloadTilesContainer';
import TileCarousel from '../Components/common/TileCarousel';
import Layout from '../Components/layout/Layout';
import { usePage, useRemember } from '@inertiajs/react';
import { Category, FetchOrder, getScreenSize, monitorScreenSize } from '../utils/helpers';
import LogoThreeToneGradientFrameOutlineNamed from '../Components/layout/LogoThreeToneGradientFrameOutlineNamed';

function Home({ carouselArchive = [], carouselNews = [], carouselFollowing = [], archivePosts = [] })
{        
    const [screenSize, setScreenSize] = useState(getScreenSize());
    const { props } = usePage();
    const initialPosts = Array.isArray(archivePosts) ? archivePosts : (archivePosts?.data || []);
    const [posts, setPosts] = useRemember(initialPosts, 'home-archivePosts');
    const heroPostCount = getHeroPostCount(screenSize);

    useEffect(() => //check screen size at regular intervals.
    {   
        const cleanup = monitorScreenSize(setScreenSize);
        return cleanup;
    }, [setScreenSize]);

    return (
        <>
        <PageHead title="Home"/>
        <div className="hero">            
            <div className='hero-logo-container'>
                {/* <img className="hero-logo" src={directory + "logo/gradient_named.svg"} alt="asatte logo"></img> */}
                <LogoThreeToneGradientFrameOutlineNamed className="hero-logo" alt={`${props.app_name} logo`}/>
            </div>      
            <div className='hero-text-container'>
                <h1 className='invisible'>{`asatte.io`}</h1>
                <div className="hero-subtitle-1">
                    <p>the premier hub</p>     
                </div>
                <div className="hero-subtitle-2">
                    <p>for internet art</p>     
                </div>
            </div>             
        </div>
        <div className="page-section top-tile-grid">
            <HeroTilesContainer 
                screenSize={screenSize} 
                posts={posts}
            />
        </div>
        {carouselNews && carouselNews.length > 0 && (
            <div className="page-section carousel">
                <TileCarousel size="small" title="news:" titleLink="/news" posts={carouselNews} />
            </div>
        )}
        {carouselFollowing && carouselFollowing.length > 0 && (
            <div className="page-section carousel">
                <TileCarousel size="small" title="users you follow:" titleLink="/dashboard/following-posts" posts={carouselFollowing} />
            </div>
        )}        
        {/* <div className="page-section carousel">
            <TileCarousel size="small" title="newest works:" posts={carouselArchive} />
        </div> */}
        <div className="page-section">
            <h2 className='big-title centered-content no-margin padded'>explore</h2>
            <AutoloadTilesContainer 
                screenSize={screenSize} 
                category={Category.Archive}
                fetchOrder={FetchOrder.Random}
                initialPosts={archivePosts}
                partialProp={'archivePosts'}
                sharedPosts={posts}
                setSharedPosts={setPosts}
                startIndex={heroPostCount}
            />
        </div>
        </>
    );
}


Home.layout = page => <Layout>{page}</Layout>;
export default Home;