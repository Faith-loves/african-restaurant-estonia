import AdminGuard from "@/components/admin/AdminGuard";
import AdminCatalogueSettings from "@/components/admin/AdminCatalogueSettings";
export default function AddOnsPage(){return <AdminGuard permission="manageMenu"><AdminCatalogueSettings mode="addons"/></AdminGuard>;}
