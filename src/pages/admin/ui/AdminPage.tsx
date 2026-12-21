import RootPageLayout from "../../../widgets/root-page-layout"
import { Outlet } from "react-router-dom"

const AdminPage = () => {
    return (
        <RootPageLayout navItems={[]}>
            <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
                <Outlet />
            </div>
        </RootPageLayout>
    )
}

export default AdminPage
