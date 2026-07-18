import { Route, Routes } from 'react-router';
import { Layout } from '@/app/Layout';
import { HomePage } from '@/pages/HomePage';
import { CraftingPage } from '@/pages/CraftingPage';
import { MaterialsPage } from '@/pages/MaterialsPage';
import { InventoryPage } from '@/pages/InventoryPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/crafting" element={<CraftingPage />} />
        <Route path="/materials" element={<MaterialsPage />} />
      </Route>
    </Routes>
  );
}
