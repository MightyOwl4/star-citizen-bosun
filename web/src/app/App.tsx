import { Navigate, Route, Routes } from 'react-router';
import { Layout } from '@/app/Layout';
import { HomePage } from '@/pages/HomePage';
import { CraftingPage } from '@/pages/CraftingPage';
import { CraftingDetailPage } from '@/pages/CraftingDetailPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { MaterialsPage } from '@/pages/MaterialsPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        {/* "Materials" = the player's holdings (renamed from Inventory
            2026-07-18); the game-data browser moved to /catalog */}
        <Route path="/materials" element={<MaterialsPage />} />
        <Route path="/crafting" element={<CraftingPage />} />
        <Route path="/crafting/:blueprintUuid" element={<CraftingDetailPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/inventory" element={<Navigate to="/materials" replace />} />
      </Route>
    </Routes>
  );
}
