import { useEffect, useState } from "react";
import PageHead from '../../Components/layout/PageHead';
import DashboardLayout from "./DashboardLayout";
import AutoloadTilesContainer from '../../Components/common/AutoloadTilesContainer';
import { Category, FetchOrder, getScreenSize, monitorScreenSize } from '../../utils/helpers';

function FollowingPosts({ followingPosts = null })
{
    const [screenSize, setScreenSize] = useState(getScreenSize());

    useEffect(() =>
    {
        const cleanup = monitorScreenSize(setScreenSize);
        return cleanup;
    }, [setScreenSize]);

    return (
        <DashboardLayout currentTab="activity" headerText="posts from users you follow">
            <PageHead title="Following Posts" />
            <AutoloadTilesContainer
                screenSize={screenSize}
                isDashboard={false}
                initialPosts={followingPosts}
                partialProp="followingPosts"
                fetchOrder={FetchOrder.Descending}
                category={Category.Archive}
            />
        </DashboardLayout>
    );
}

export default FollowingPosts;
