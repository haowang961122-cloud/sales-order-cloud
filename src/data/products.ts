// EXPORTS: IProduct, loadProducts, saveProduct, deleteProduct, updateProduct, getProductById
import { queueSharedSnapshotSync } from './sharedSnapshot';

export interface IProduct {
  id: string;
  name: string; // 名称
  code: string; // 产品编号
  color: string; // 颜色
  spec: string; // 规格型号
  unit: string; // 单位
  price: number; // 单价
  unitCost: number; // 单位入库成本
  unitCostKnown?: boolean; // 是否已维护成本（允许明确维护为 0）
  supplier?: string; // 供应商名称
};

const NS = 'sales-order-app';
const PRODUCTS_KEY = 'products';

// 首次使用写入示例商品（源自原始销售单）
const SEED_PRODUCTS: IProduct[] = [
  { id: 'p-seed-1', name: 'UV高光单面', code: '', color: 'E0颗粒', spec: '48尺', unit: '张', price: 85, unitCost: 0, unitCostKnown: false },
  { id: 'p-seed-2', name: '封边条', code: '', color: '', spec: '1*22', unit: '米', price: 0.8, unitCost: 0, unitCostKnown: false },
];

export function loadProducts(): IProduct[] {
  try {
    const raw = localStorage.getItem(`${NS}:${PRODUCTS_KEY}`);
    if (raw) {
      const list = JSON.parse(raw) as IProduct[];
      if (Array.isArray(list) && list.length > 0) {
        return list.map((product) => ({
          ...product,
          supplier: typeof product.supplier === 'string' ? product.supplier : '',
          unitCost: Number.isFinite(product.unitCost) ? Math.max(0, product.unitCost) : 0,
          unitCostKnown: typeof product.unitCostKnown === 'boolean' ? product.unitCostKnown : product.unitCost > 0,
        }));
      }
    }
  } catch {
    /* 隐私模式静默降级 */
  }
  // 首次：种入示例商品
  const seeded = SEED_PRODUCTS.map((p) => ({ ...p }));
  try {
    localStorage.setItem(`${NS}:${PRODUCTS_KEY}`, JSON.stringify(seeded));
    queueSharedSnapshotSync();
  } catch {
    /* 隐私模式静默降级 */
  }
  return seeded;
}

function writeProducts(list: IProduct[]): void {
  try {
    localStorage.setItem(`${NS}:${PRODUCTS_KEY}`, JSON.stringify(list));
    queueSharedSnapshotSync();
  } catch {
    /* 隐私模式静默降级 */
  }
}

export function saveProduct(product: IProduct): void {
  const list = loadProducts();
  writeProducts([product, ...list]);
}

export function updateProduct(product: IProduct): void {
  const list = loadProducts();
  writeProducts(list.map((p) => (p.id === product.id ? product : p)));
}

export function deleteProduct(id: string): void {
  const list = loadProducts();
  writeProducts(list.filter((p) => p.id !== id));
}

export function getProductById(id: string): IProduct | undefined {
  return loadProducts().find((p) => p.id === id);
}
