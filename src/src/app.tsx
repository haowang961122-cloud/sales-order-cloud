import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import HomePage from '@/pages/HomePage/HomePage';
import OrdersPage from '@/pages/OrdersPage/OrdersPage';
import OrderDetailPage from '@/pages/OrderDetailPage/OrderDetailPage';
import ProductsPage from '@/pages/ProductsPage/ProductsPage';
import CustomersPage from '@/pages/CustomersPage/CustomersPage';
import NotFoundPage from '@/pages/NotFoundPage/NotFoundPage';
import { isLocalDesktop } from '@/data/sharedSnapshot';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={isLocalDesktop() ? <HomePage /> : <Navigate to="/orders" replace />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="customers" element={<CustomersPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
