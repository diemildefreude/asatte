import DashboardLayout from "./dashboard/DashboardLayout";
import LoadItems from '../Components/common/LoadItems';
import '../Components/common/Users.css';
import { usePage } from '@inertiajs/react';
import UserCircle from '../Components/common/UserCircle';
import PageHead from "../Components/layout/PageHead";

const FOLLOWERS_PER_PAGE = 100;
const HEADER_TEXT = "users you follow";

function Following()
{
    const { props } = usePage();
    const user = props.auth?.user;

    if (!user) {
        return null;
    }

    return (
        <DashboardLayout
            headerText={HEADER_TEXT}
            currentTab="activity"
        >
            <PageHead title="Following" />
            <LoadItems
                isFullPage={true}
                partialProp="usersList"
                renderMethod={(u) => ({ user: u })}
                Component={UserCircle}
                itemString="users"
                fetchAmount={FOLLOWERS_PER_PAGE}
                classes="side-padded"
                emptyMessage="In user profiles, click their avatar to follow them."
            />
        </DashboardLayout>
    );
}

export default Following;
