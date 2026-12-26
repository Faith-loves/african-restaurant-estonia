import AdminGuard from "@/components/admin/AdminGuard";
import AdminCatalogueSettings from "@/components/admin/AdminCatalogueSettings";
export default function CategoriesPage(){return <AdminGuard permission="manageMenu"><AdminCatalogueSettings mode="categories"/></AdminGuard>;}
