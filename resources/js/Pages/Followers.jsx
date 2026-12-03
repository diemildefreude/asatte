import DashboardLayout from "./dashboard/DashboardLayout";
import LoadItems from '../Components/common/LoadItems';
import '../Components/common/Users.css';
import PageHead from '../Components/layout/PageHead';
import { usePage } from '@inertiajs/react';
import UserCircle from '../Components/common/UserCircle';

const MEMBERS_PER_PAGE = 100;
const HEADER_TEXT = "your followers";

function Followers()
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
            <PageHead title="Followers" />
            <LoadItems
                isFullPage={true}
                partialProp="usersList"
                renderMethod={(u) => ({ user: u })}
                Component={UserCircle}
                itemString="users"
                fetchAmount={MEMBERS_PER_PAGE}
                classes="side-padded"
            />
        </DashboardLayout>
    );
}

export default Followers;
