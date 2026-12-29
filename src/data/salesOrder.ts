// EXPORTS: ISalesLine, ISalesOrder, loadOrders, saveOrder, deleteOrder, updateOrder, getOrder, setOrderShipped, isShipped, lineAmount, lineUnitCost, lineUnitCostKnown, lineCost, orderCost, orderFixedCost, orderUncostedLineCount, orderGrossProfit, orderGrossMargin, orderSubtotal, orderPackingFee, orderDeliveryFee, orderTotal, unpaidAmount, formatMoney, moneyToChinese, makeOrderNumber, createEmptyLine, todayStr
import { loadProducts } from './products';
import { queueSharedSnapshotSync } from './sharedSnapshot';

export interface ISalesLine {
  id: string;
  code: string; // 产品编号
  name: string; // 名称
  color: string; // 颜色
  spec: string; // 规格型号
  unit: string; // 单位
  qty: number; // 数量
  price: number; // 单价
  unitCost?: number; // 成交时的单位入库成本快照（内部核算，不打印）
  unitCostKnown?: boolean; // 成交时成本是否已维护
  remark: string; // 备注
}

export interface ISalesOrder {
  id: string;
  no: string; // 单号，如 XSD-20261009-001
  customerName: string;
  phone: string;
  date: string; // YYYY-MM-DD
  address: string; // 客户联系地址
  lines: ISalesLine[];
  packingFee: number; // 打包费
  deliveryFee: number; // 配送费
  deposit: number; // 已付订金
  note: string; // 说明
  shipped?: boolean; // 是否已发货（内部标记，不打印）
  shippedAt?: string; // 标记发货的时间（ISO）
  shippedUpdatedAt?: string; // 最后一次改发货状态的时间（ISO），用于手机与电脑之间谁更新以谁为准
  createdAt: string; // ISO 时间戳
}

const NS = 'sales-order-app';
const ORDERS_KEY = 'orders';
const ORDER_SEQUENCES_KEY = 'order-sequences';

// 销售单底部备注条款（全局可编辑默认值）
const FOOTER_NOTE_KEY = 'footer-note';
export const DEFAULT_FOOTER_NOTE =
  '收货时请当场验货，如有问题当场说明，客户收货后5天之内没有反馈，自动确认产品合格。\n所有产品价格不含税，不含运费，需要发票请单独说明。';

export function getFooterNote(): string {
  try {
    const raw = localStorage.getItem(`${NS}:${FOOTER_NOTE_KEY}`);
    if (raw && raw.trim()) return raw;
  } catch {
    /* 静默 */
  }
  return DEFAULT_FOOTER_NOTE;
}

export function setFooterNote(text: string): void {
  try {
    localStorage.setItem(`${NS}:${FOOTER_NOTE_KEY}`, text);
    queueSharedSnapshotSync();
  } catch {
    /* 静默 */
  }
}

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `${Date.now().toString(36)}-${idCounter}`;
}

export function createEmptyLine(): ISalesLine {
  return { id: nextId(), code: '', name: '', color: '', spec: '', unit: '', qty: 0, price: 0, remark: '' };
}

function readOrders(): ISalesOrder[] {
  try {
    const raw = localStorage.getItem(`${NS}:${ORDERS_KEY}`);
    return raw ? (JSON.parse(raw) as ISalesOrder[]) : [];
  } catch {
    return [];
  }
}

function writeOrders(list: ISalesOrder[]): void {
  try {
    localStorage.setItem(`${NS}:${ORDERS_KEY}`, JSON.stringify(list));
    queueSharedSnapshotSync();
  } catch {
    /* 隐私模式静默降级 */
  }
}

function readOrderSequences(): Record<string, number> {
  try {
    const raw = localStorage.getItem(`${NS}:${ORDER_SEQUENCES_KEY}`);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function rememberOrderNumber(no: string): void {
  const match = /^XSD-(\d{8})-(\d+)$/.exec(no);
  if (!match) return;
  const [, date, rawSequence] = match;
  const sequence = Number(rawSequence);
  if (!Number.isSafeInteger(sequence) || sequence < 1) return;

  const sequences = readOrderSequences();
  sequences[date] = Math.max(Number(sequences[date]) || 0, sequence);
  try {
    localStorage.setItem(`${NS}:${ORDER_SEQUENCES_KEY}`, JSON.stringify(sequences));
    queueSharedSnapshotSync();
  } catch {
    /* 单据本身仍可保存，序号从现存单据继续计算 */
  }
}

function todayStrFn(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export const todayStr = todayStrFn;

export function makeOrderNumber(date: string): string {
  const compact = date.replace(/-/g, '');
  const prefix = `XSD-${compact}-`;
  const existing = readOrders();
  const existingHighest = existing.reduce((highest, order) => {
    if (!order.no.startsWith(prefix)) return highest;
    const sequence = Number(order.no.slice(prefix.length));
    return Number.isInteger(sequence) && sequence > highest ? sequence : highest;
  }, 0);
  const highestSequence = Math.max(existingHighest, Number(readOrderSequences()[compact]) || 0);
  return `${prefix}${String(highestSequence + 1).padStart(3, '0')}`;
}

export function loadOrders(): ISalesOrder[] {
  const existing = readOrders();
  if (existing.length > 0) return existing;
  // 首次打开，注入一份示例销售单（来自用户上传的 2026-09-03 原单数据）
  const sample: ISalesOrder = {
    id: 'sample-1',
    no: 'XSD-20260903-001',
    customerName: '枣庄固诺',
    phone: '',
    date: '2026-09-03',
    address: '',
    lines: [
      { id: 's1', code: '', name: 'UV高光单面', color: 'E0颗粒', spec: '48尺', unit: '', qty: 13, price: 85, remark: '' },
      { id: 's2', code: '', name: '封边条', color: '', spec: '1*22', unit: '', qty: 600, price: 0.8, remark: '' },
    ],
    packingFee: 50,
    deliveryFee: 0,
    deposit: 0,
    note: '提货时需付清尾款',
    createdAt: new Date().toISOString(),
  };
  writeOrders([sample]);
  return [sample];
}

export function getOrder(id: string): ISalesOrder | undefined {
  return readOrders().find((o) => o.id === id);
}

export function saveOrder(order: ISalesOrder): void {
  const list = readOrders();
  writeOrders([order, ...list]);
  rememberOrderNumber(order.no);
}

export function updateOrder(order: ISalesOrder): void {
  const list = readOrders();
  writeOrders(list.map((o) => (o.id === order.id ? order : o)));
  rememberOrderNumber(order.no);
}

export function deleteOrder(id: string): void {
  const list = readOrders();
  const deletedOrder = list.find((order) => order.id === id);
  if (deletedOrder) rememberOrderNumber(deletedOrder.no);
  writeOrders(list.filter((o) => o.id !== id));
}

// 标记 / 取消"已发货"。只改本机数据并同步，不动其他字段。
export function setOrderShipped(id: string, shipped: boolean): ISalesOrder | undefined {
  const target = readOrders().find((order) => order.id === id);
  if (!target) return undefined;
  const now = new Date().toISOString();
  const next: ISalesOrder = { ...target, shipped, shippedUpdatedAt: now };
  if (shipped) next.shippedAt = now;
  else delete next.shippedAt;
  updateOrder(next);
  return next;
}

export function isShipped(order: ISalesOrder): boolean {
  return order.shipped === true;
}

// EXPORTS: ICustomerOption, getCustomerOptions
export interface ICustomerOption {
  name: string;
  phone: string;
  address: string;
}

// 汇总历史销售单中出现的客户（按最新一张单取联系方式），供选择老客户
export function getCustomerOptions(): ICustomerOption[] {
  return loadCustomers().map((c) => ({ name: c.name, phone: c.phone, address: c.address }));
}

// ============ 客户资料档案 ============
export interface ICustomer {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  createdAt: string;
}

const CUSTOMERS_KEY = 'customers';

function readCustomers(): ICustomer[] {
  try {
    const raw = localStorage.getItem(`${NS}:${CUSTOMERS_KEY}`);
    return raw ? (JSON.parse(raw) as ICustomer[]) : [];
  } catch {
    return [];
  }
}

function writeCustomers(list: ICustomer[]): void {
  try {
    localStorage.setItem(`${NS}:${CUSTOMERS_KEY}`, JSON.stringify(list));
    queueSharedSnapshotSync();
  } catch {
    /* 静默降级 */
  }
}

export function loadCustomers(): ICustomer[] {
  const existing = readCustomers();
  if (existing.length > 0) return existing;
  // 首次打开：从已有销售单自动迁移客户进档案
  const orders = readOrders();
  const map = new Map<string, ICustomer>();
  for (const o of orders) {
    const n = o.customerName.trim();
    if (!n || map.has(n)) continue;
    map.set(n, {
      id: nextId(),
      name: n,
      phone: o.phone || '',
      address: o.address || '',
      note: '',
      createdAt: o.createdAt || new Date().toISOString(),
    });
  }
  const list = [...map.values()];
  writeCustomers(list);
  return list;
}

export function saveCustomer(data: Omit<ICustomer, 'id' | 'createdAt'>): ICustomer {
  const cust: ICustomer = { ...data, id: nextId(), createdAt: new Date().toISOString() };
  writeCustomers([cust, ...readCustomers()]);
  return cust;
}

export function updateCustomer(c: ICustomer): void {
  writeCustomers(readCustomers().map((x) => (x.id === c.id ? c : x)));
}

export function deleteCustomer(id: string): void {
  writeCustomers(readCustomers().filter((x) => x.id !== id));
}

// 保存销售单时，把该客户自动 upsert 进档案（同名合并，补齐联系方式）
export function upsertCustomerFromOrder(o: ISalesOrder): void {
  const n = o.customerName.trim();
  if (!n) return;
  const list = readCustomers();
  const idx = list.findIndex((c) => c.name.trim() === n);
  if (idx >= 0) {
    const c = list[idx];
    list[idx] = { ...c, phone: o.phone || c.phone, address: o.address || c.address };
    writeCustomers(list);
  } else {
    writeCustomers([
      {
        id: nextId(),
        name: n,
        phone: o.phone || '',
        address: o.address || '',
        note: '',
        createdAt: o.createdAt || new Date().toISOString(),
      },
      ...list,
    ]);
  }
}

// 某客户的历史订单统计（用于档案列表展示）
export function customerOrderStats(customerName: string) {
  const name = customerName.trim();
  const orders = readOrders().filter((o) => o.customerName.trim() === name);
  const count = orders.length;
  const total = orders.reduce((s, o) => s + orderTotal(o), 0);
  const unpaid = orders.reduce((s, o) => s + unpaidAmount(o), 0);
  const grossProfit = orders.reduce((s, o) => s + orderGrossProfit(o), 0);
  const uncostedLineCount = orders.reduce((s, o) => s + orderUncostedLineCount(o), 0);
  const lastDate = orders
    .map((o) => o.date)
    .sort()
    .pop() || '';
  return { count, total, unpaid, grossProfit, uncostedLineCount, lastDate };
}

// 计算金额
export function lineAmount(line: ISalesLine): number {
  return line.qty * line.price;
}

export function orderSubtotal(order: ISalesOrder): number {
  return order.lines.reduce((s, l) => s + lineAmount(l), 0);
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function matchingProductForLine(line: ISalesLine) {
  const normalize = (value: string | undefined) => (value || '').trim().toLowerCase();
  const products = loadProducts();
  const lineFields = ['code', 'color', 'spec', 'unit'] as const;
  const identityMatches = products.filter((product) =>
    normalize(product.name) === normalize(line.name) &&
    lineFields.every((field) => !normalize(line[field]) || normalize(product[field]) === normalize(line[field]))
  );
  const uniqueCost = identityMatches.length > 0 &&
    identityMatches.every((product) => product.unitCost === identityMatches[0].unitCost)
    ? identityMatches[0].unitCost
    : undefined;
  const codeMatches = line.code
    ? products.filter((product) => normalize(product.code) === normalize(line.code))
    : [];
  const codeCost = codeMatches.length > 0 && codeMatches.every((product) => product.unitCost === codeMatches[0].unitCost)
    ? codeMatches[0].unitCost
    : undefined;
  return identityMatches.length === 1 || uniqueCost !== undefined
    ? identityMatches[0]
    : codeCost !== undefined
      ? codeMatches[0]
      : undefined;
}

// 老订单没有成本快照时，按商品档案中匹配的商品估算；新订单会保存成本快照。
export function lineUnitCost(line: ISalesLine): number {
  if (typeof line.unitCost === 'number' && Number.isFinite(line.unitCost) && line.unitCost >= 0) return line.unitCost;
  return Math.max(0, Number(matchingProductForLine(line)?.unitCost) || 0);
}

export function lineUnitCostKnown(line: ISalesLine): boolean {
  if (typeof line.unitCostKnown === 'boolean') return line.unitCostKnown;
  if (typeof line.unitCost === 'number' && line.unitCost > 0) return true;
  return matchingProductForLine(line)?.unitCostKnown === true;
}

export function lineCost(line: ISalesLine): number {
  return roundMoney(line.qty * lineUnitCost(line));
}

export const FIXED_PACKING_COST = 30;
export const FIXED_DELIVERY_COST = 50;

export function orderFixedCost(order: ISalesOrder): number {
  // 空白草稿暂不计固定成本；有商品数量后按每单扣除。
  const hasItems = order.lines.some((line) => line.name.trim() && line.qty > 0);
  return hasItems ? FIXED_PACKING_COST + FIXED_DELIVERY_COST : 0;
}

export function orderCost(order: ISalesOrder): number {
  return roundMoney(order.lines.reduce((sum, line) => sum + lineCost(line), 0));
}

export function orderUncostedLineCount(order: ISalesOrder): number {
  return order.lines.filter((line) => line.name.trim() && line.qty > 0 && !lineUnitCostKnown(line)).length;
}

// 毛利按商品入库成本及每单固定打包、配送成本核算。
export function orderGrossProfit(order: ISalesOrder): number {
  return roundMoney(orderTotal(order) - orderCost(order) - orderFixedCost(order));
}

export function orderGrossMargin(order: ISalesOrder): number {
  const total = orderTotal(order);
  return total > 0 ? (orderGrossProfit(order) / total) * 100 : 0;
}

export function orderPackingFee(order: ISalesOrder): number {
  return order.packingFee || 0;
}

export function orderDeliveryFee(order: ISalesOrder): number {
  return order.deliveryFee || 0;
}

export function orderTotal(order: ISalesOrder): number {
  return orderSubtotal(order) + orderPackingFee(order) + orderDeliveryFee(order);
}

export function unpaidAmount(order: ISalesOrder): number {
  return orderTotal(order) - (order.deposit || 0);
}

export function formatMoney(n: number): string {
  const num = Number.isFinite(n) ? n : 0;
  return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 阿拉伯数字金额转中文大写（元角分）
const CN_DIGIT = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
const CN_GROUP = ['', '万', '亿', '万亿'];
const CN_POS = ['', '拾', '佰', '仟'];

function sectionToCn(section: number): string {
  if (section === 0) return '';
  let s = '';
  let p = 0;
  let needZero = false;
  while (section > 0) {
    const d = section % 10;
    if (d === 0) {
      needZero = true;
    } else {
      if (needZero && s !== '') s = '零' + s;
      s = CN_DIGIT[d] + CN_POS[p] + s;
      needZero = false;
    }
    p += 1;
    section = Math.floor(section / 10);
  }
  return s;
}

function integerToCn(num: number): string {
  if (num === 0) return '零';
  let str = String(num);
  const padLen = (4 - (str.length % 4)) % 4;
  str = '0'.repeat(padLen) + str;
  let out = '';
  let gi = Math.floor((str.length - 1) / 4);
  let zeroPending = false;
  for (let i = 0; i < str.length; i += 4) {
    const section = Number(str.slice(i, i + 4));
    if (section !== 0) {
      let part = sectionToCn(section);
      if (zeroPending || (out !== '' && section < 1000)) part = '零' + part;
      out += part + CN_GROUP[gi];
      zeroPending = false;
    } else {
      zeroPending = true;
    }
    gi -= 1;
  }
  return out;
}

export function moneyToChinese(n: number): string {
  const num = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  if (num < 0) return '负' + moneyToChinese(-num);
  if (num === 0) return '零元整';
  const integer = Math.floor(num);
  const dec = Math.round((num - integer) * 100);
  const jiao = Math.floor(dec / 10);
  const fen = dec % 10;

  let result = integer === 0 ? '零元' : integerToCn(integer) + '元';
  if (jiao === 0 && fen === 0) result += '整';
  else if (jiao === 0) result += '零' + CN_DIGIT[fen] + '分';
  else if (fen === 0) result += CN_DIGIT[jiao] + '角';
  else result += CN_DIGIT[jiao] + '角' + CN_DIGIT[fen] + '分';
  return result;
}
