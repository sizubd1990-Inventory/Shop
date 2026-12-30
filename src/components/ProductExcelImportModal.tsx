import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { Modal } from './Modal';
import { formatMoney, formatNumber, sanitizeSku } from '../lib/format';
import {
  importProductsFromExcel,
  type ExcelProductRowInput,
} from '../services/inventoryService';
import type {
  CurrencyCode,
  InventoryItem,
  LanguageCode,
  Product,
  Shop,
} from '../types/inventory';

interface ProductExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  uid: string;
  shops: Shop[];
  existingProducts: Product[];
  existingInventory: InventoryItem[];
  currency: CurrencyCode;
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface ParsedRow {
  rowNo: number;
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  stockQty: number;
  shelfLocation: string;
  supplierName: string;
  notes: string;
  isDuplicate: boolean;
  error?: string;
}

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, '');
}

function parseNum(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[,৳$€₹\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function downloadExcelTemplate() {
  const rows = [
    {
      Name: 'Bosch GSB 550 Impact Drill',
      SKU: 'HW-DRL-901',
      Category: 'Power Tools',
      Unit: 'pcs',
      'Cost Price': 3200,
      'Selling Price': 4500,
      'Stock Qty': 10,
      'Reorder Level': 4,
      Shelf: 'PT-01',
      Supplier: 'Nawabpur Tools Importers',
      Notes: '550W heavy duty drill',
    },
    {
      Name: 'UPVC Pressure Pipe 1" (10ft)',
      SKU: 'HW-PIP-902',
      Category: 'Plumbing & Sanitary',
      Unit: 'pcs',
      'Cost Price': 240,
      'Selling Price': 360,
      'Stock Qty': 40,
      'Reorder Level': 15,
      Shelf: 'PL-01',
      Supplier: 'RFL Plumbing & Sanitary',
      Notes: 'Schedule 80 pipe',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 30 },
    { wch: 15 },
    { wch: 22 },
    { wch: 8 },
    { wch: 12 },
    { wch: 14 },
    { wch: 11 },
    { wch: 14 },
    { wch: 10 },
    { wch: 26 },
    { wch: 26 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Products');
  XLSX.writeFile(workbook, 'hardware-products-template.xlsx');
}

export function ProductExcelImportModal({
  open,
  onClose,
  uid,
  shops,
  existingProducts,
  existingInventory,
  currency,
  language,
  onNotify,
}: ProductExcelImportModalProps) {
  const bn = language === 'bn';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [targetShopId, setTargetShopId] = useState(() => shops[0]?.id || '');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);

  const existingSkuSet = useMemo(
    () => new Set(existingProducts.map((p) => p.sku.toUpperCase())),
    [existingProducts],
  );

  const resetState = () => {
    setFileName('');
    setParsedRows([]);
    setDragActive(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const parseFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      onNotify(
        'error',
        bn
          ? 'অনুগ্রহ করে শুধু .xlsx, .xls অথবা .csv ফাইল আপলোড করুন।'
          : 'Please upload a valid .xlsx, .xls, or .csv file.',
      );
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const workbook = XLSX.read(buf, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        throw new Error(bn ? 'Excel ফাইলে কোনো শিট পাওয়া যায়নি।' : 'No sheet found in the file.');
      }
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheet], {
        header: 1,
        defval: '',
      });

      if (matrix.length === 0) {
        throw new Error(bn ? 'Excel ফাইলে কোনো পণ্যের তথ্য নেই।' : 'The uploaded file has no data rows.');
      }

      // Find the actual header row (handles sheets with blank/title row 1 like the uploaded pipe sheet)
      let headerIdx = -1;
      for (let i = 0; i < Math.min(10, matrix.length); i++) {
        const normCells = (matrix[i] || []).map((c) => normalizeHeader(String(c ?? '')));
        const hasNameCol = normCells.some((c) =>
          ['name', 'itemname', 'productname', 'product', 'item', 'title', 'পণ্য', 'নাম'].includes(c),
        );
        const hasCodeOrPrice = normCells.some((c) =>
          ['sku', 'skucode', 'code', 'itemcode', 'costprice', 'dp', 'mrp', 'sellingprice', 'কোড'].includes(c),
        );
        if (hasNameCol && hasCodeOrPrice) {
          headerIdx = i;
          break;
        }
      }
      if (headerIdx === -1) headerIdx = 0;

      const headers = (matrix[headerIdx] || []).map((h) => String(h ?? '').trim());
      const normHeaders = headers.map((h) => normalizeHeader(h));
      const findCol = (aliases: string[]): number => {
        for (const alias of aliases) {
          const target = normalizeHeader(alias);
          const idx = normHeaders.findIndex((h) => h === target);
          if (idx !== -1) return idx;
        }
        return -1;
      };

      const colName = findCol(['name', 'itemname', 'productname', 'product', 'item', 'title', 'পণ্য', 'নাম']);
      const colSku = findCol(['sku', 'skucode', 'code', 'barcode', 'itemcode', 'কোড']);
      const colCat = findCol(['category', 'dept', 'department', 'group', 'type', 'ক্যাটাগরি']);
      const colUnit = findCol(['unit', 'uom', 'একক']);
      const colCost = findCol(['costprice', 'dp', 'cost', 'buyprice', 'purchaseprice', 'ক্রয়মূল্য', 'কেনাদাম']);
      const colSell = findCol(['sellingprice', 'mrp', 'saleprice', 'sellprice', 'price', 'বিক্রয়মূল্য', 'দাম']);
      const colStock = findCol(['stockqty', 'stock', 'openingstock', 'qty', 'quantity', 'স্টক', 'পরিমাণ']);
      const colReorder = findCol(['reorderlevel', 'reorder', 'minstock', 'alertqty', 'মিনিমামস্টক']);
      const colShelf = findCol(['shelf', 'shelflocation', 'rack', 'bin', 'শেলফ']);
      const colSupplier = findCol(['supplier', 'suppliername', 'vendor', 'সাপ্লায়ার']);
      const colNotes = findCol(['notes', 'note', 'description', 'details', 'নোট']);
      const colDoFactor = findCol(['dofactor', 'factor']);
      const colThickness = findCol(['thickness', 'size']);
      const colTp = findCol(['tp', 'tradeprice']);
      const colStatus = findCol(['status']);

      let activeSectionCategory = 'Hardware';
      const seenInFile = new Set<string>();
      const normalized: ParsedRow[] = [];

      for (let r = headerIdx + 1; r < matrix.length && normalized.length < 500; r++) {
        const arr = matrix[r] || [];
        const cell = (idx: number) => (idx >= 0 && arr[idx] !== undefined && arr[idx] !== null ? String(arr[idx]).trim() : '');
        const nonEmptyCount = arr.filter((v) => String(v ?? '').trim() !== '').length;
        if (nonEmptyCount === 0) continue;

        const name = cell(colName);
        const rawSku = cell(colSku);

        // Detect category section header rows (like "HDPE Coil Pipe Double Layer" or "uPVC Pipe 110mm")
        if (!rawSku && colCat === -1) {
          const sectionText =
            arr.map((v) => String(v ?? '').trim()).find((v) => v.length > 0) || '';
          if (sectionText && nonEmptyCount <= 2) {
            activeSectionCategory = sectionText;
            continue;
          }
        }

        const sku = sanitizeSku(rawSku);
        const category = cell(colCat) || activeSectionCategory;
        const unit = cell(colUnit) || 'pcs';
        const costRaw = cell(colCost);
        const sellRaw = cell(colSell);
        const stockRaw = cell(colStock);
        const reorderRaw = cell(colReorder);
        const shelfLocation = cell(colShelf);
        const supplierName = cell(colSupplier);
        const extraSpecs = [
          cell(colDoFactor) ? `Do Factor: ${cell(colDoFactor)}` : '',
          cell(colThickness) ? `Thickness: ${cell(colThickness)}` : '',
          cell(colTp) ? `TP: ${cell(colTp)}` : '',
          cell(colStatus) ? `Status: ${cell(colStatus)}` : '',
        ].filter(Boolean);
        const baseNotes = cell(colNotes);
        const notes = [baseNotes, ...extraSpecs].filter(Boolean).join(' | ');
        const rowNo = r + 1;

        const costPrice = parseNum(costRaw, 0);
        const sellingPrice = parseNum(sellRaw, 0);
        const stockQty = parseNum(stockRaw, 0);
        const reorderLevel = parseNum(reorderRaw, 10);

        let error: string | undefined;
        if (!name) {
          error = bn ? 'পণ্যের নাম নেই' : 'Missing name';
        } else if (!sku) {
          error = bn ? 'সঠিক SKU কোড নেই' : 'Missing valid SKU';
        } else if (seenInFile.has(sku.toUpperCase())) {
          error = bn ? 'ফাইলে ডুপ্লিকেট SKU' : 'Duplicate SKU in file';
        } else if (!Number.isFinite(costPrice) || costPrice < 0) {
          error = bn ? 'ক্রয় মূল্য সঠিক নয়' : 'Invalid cost price';
        } else if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
          error = bn ? 'বিক্রয় মূল্য সঠিক নয়' : 'Invalid selling price';
        } else if (!Number.isFinite(stockQty) || stockQty < 0) {
          error = bn ? 'স্টক পরিমাণ সঠিক নয়' : 'Invalid stock qty';
        }

        if (sku) seenInFile.add(sku.toUpperCase());

        normalized.push({
          rowNo,
          name,
          sku,
          category,
          unit,
          costPrice: Number.isFinite(costPrice) ? Math.max(0, costPrice) : 0,
          sellingPrice: Number.isFinite(sellingPrice) ? Math.max(0, sellingPrice) : 0,
          reorderLevel: Number.isFinite(reorderLevel) ? Math.max(0, Math.round(reorderLevel)) : 10,
          stockQty: Number.isFinite(stockQty) ? Math.max(0, Math.round(stockQty)) : 0,
          shelfLocation,
          supplierName,
          notes,
          isDuplicate: Boolean(sku && existingSkuSet.has(sku.toUpperCase())),
          error,
        });
      }

      setFileName(file.name);
      setParsedRows(normalized);
      if (!targetShopId && shops.length > 0) {
        setTargetShopId(shops[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to parse Excel file.');
    }
  };

  const stats = useMemo(() => {
    const invalid = parsedRows.filter((r) => Boolean(r.error)).length;
    const duplicates = parsedRows.filter((r) => !r.error && r.isDuplicate).length;
    const newValid = parsedRows.filter((r) => !r.error && !r.isDuplicate).length;
    const readyToImport = parsedRows.filter((r) => !r.error && (!r.isDuplicate || updateExisting));
    const totalStockUnits = readyToImport.reduce((a, r) => a + r.stockQty, 0);
    return {
      total: parsedRows.length,
      invalid,
      duplicates,
      newValid,
      readyCount: readyToImport.length,
      totalStockUnits,
    };
  }, [parsedRows, updateExisting]);

  const handleImport = async () => {
    const ready: ExcelProductRowInput[] = parsedRows
      .filter((r) => !r.error && (!r.isDuplicate || updateExisting))
      .map((r) => ({
        name: r.name,
        sku: r.sku,
        category: r.category,
        unit: r.unit,
        costPrice: r.costPrice,
        sellingPrice: r.sellingPrice,
        reorderLevel: r.reorderLevel,
        stockQty: r.stockQty,
        shelfLocation: r.shelfLocation,
        supplierName: r.supplierName,
        notes: r.notes,
      }));

    if (ready.length === 0) {
      onNotify('error', bn ? 'ইমপোর্ট করার মতো কোনো বৈধ পণ্য নেই।' : 'No valid products to import.');
      return;
    }

    setImporting(true);
    try {
      const res = await importProductsFromExcel(uid, ready, {
        existingProducts,
        existingInventory,
        updateExisting,
        shopId: targetShopId || undefined,
      });
      onNotify(
        'success',
        bn
          ? `সফল! ${res.created}টি নতুন পণ্য, ${res.updated}টি আপডেট, ${res.skipped}টি স্কিপ এবং ${res.stocked}টি পণ্যের স্টক যুক্ত হয়েছে।`
          : `Imported ${res.created} new, updated ${res.updated}, skipped ${res.skipped}, stocked ${res.stocked} products.`,
      );
      resetState();
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Excel import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={bn ? 'Excel থেকে পণ্য আপলোড করুন' : 'Import Products from Excel'}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Top helper + download template */}
        <div className="glass-panel-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#4B5563] space-y-0.5">
            <p className="font-semibold text-[#111827] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-foreground" />
              {bn
                ? '.xlsx, .xls অথবা .csv ফাইল সাপোর্ট করে (সর্বোচ্চ ৫০০ পণ্য)'
                : 'Supports .xlsx, .xls, or .csv files (up to 500 rows)'}
            </p>
            <p>
              {bn
                ? 'কলাম: Name, SKU, Category, Unit, Cost Price, Selling Price, Stock Qty, Reorder Level, Shelf, Supplier, Notes — অথবা Item Name, Code, Unit, Do Factor, Thickness, DP, TP, MRP, Status'
                : 'Columns: Name, SKU, Category, Unit, Cost Price, Selling Price, Stock Qty, Reorder Level, Shelf, Supplier, Notes — or grouped sheets with Item Name, Code, Unit, Do Factor, Thickness, DP, TP, MRP, Status'}
            </p>
          </div>
          <button
            type="button"
            onClick={downloadExcelTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-foreground bg-secondary border border-border rounded-xl hover:bg-[#D1FAE5] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {bn ? 'নমুনা Excel ডাউনলোড' : 'Download Template (.xlsx)'}
          </button>
        </div>

        {/* Dropzone */}
        {parsedRows.length === 0 ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void parseFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
              dragActive
                ? 'border-[#0F5132] bg-[#ECF5F0]/50'
                : 'border-[#CBD5E1] bg-muted/60 hover:bg-muted/60'
            }`}
          >
            <Upload className="w-8 h-8 text-foreground mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#111827]">
              {bn
                ? 'Excel ফাইল এখানে ড্রপ করুন অথবা ক্লিক করে নির্বাচন করুন'
                : 'Drop your Excel file here or click to browse'}
            </p>
            <p className="text-xs text-[#6B7280] mt-1">(.xlsx, .xls, .csv)</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void parseFile(f);
              }}
            />
          </div>
        ) : (
          <>
            {/* File bar & import options */}
            <div className="flex flex-wrap items-center justify-between gap-3 glass-panel-subtle rounded-xl px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="w-4 h-4 text-foreground shrink-0" />
                <span className="text-xs font-medium text-[#111827] truncate">{fileName}</span>
                <button
                  type="button"
                  onClick={resetState}
                  className="p-1 text-[#6B7280] hover:text-[#B91C1C]"
                  aria-label="Clear file"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {shops.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-[#374151]">
                    <span>{bn ? 'স্টক দোকান:' : 'Stock shop:'}</span>
                    <select
                      value={targetShopId}
                      onChange={(e) => setTargetShopId(e.target.value)}
                      className="px-2.5 py-1 text-xs glass-input rounded-lg"
                    >
                      <option value="">{bn ? 'স্টক যোগ হবে না' : 'Do not import stock'}</option>
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 text-[#374151] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  <span>{bn ? 'একই SKU আপডেট করুন' : 'Update existing SKUs'}</span>
                </label>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 glass-panel-subtle rounded-xl overflow-hidden text-xs">
              <div className="p-3">
                <span className="text-[#6B7280] block">{bn ? 'মোট সারি' : 'Rows parsed'}</span>
                <span className="font-mono font-semibold text-base text-[#111827]">{stats.total}</span>
              </div>
              <div className="p-3 border-l border-border">
                <span className="text-[#6B7280] block">{bn ? 'নতুন পণ্য' : 'New valid'}</span>
                <span className="font-mono font-semibold text-base text-[#15803D]">{stats.newValid}</span>
              </div>
              <div className="p-3 border-l border-border">
                <span className="text-[#6B7280] block">{bn ? 'ডুপ্লিকেট SKU' : 'Existing SKUs'}</span>
                <span className="font-mono font-semibold text-base text-[#B45309]">{stats.duplicates}</span>
              </div>
              <div className="p-3 border-l border-border">
                <span className="text-[#6B7280] block">{bn ? 'ত্রুটিযুক্ত' : 'Errors'}</span>
                <span className={`font-mono font-semibold text-base ${stats.invalid > 0 ? 'text-[#B91C1C]' : 'text-[#6B7280]'}`}>
                  {stats.invalid}
                </span>
              </div>
            </div>

            {/* Preview Table */}
            <div className="max-h-72 overflow-auto rounded-xl border border-border bg-muted/60">
              <table className="w-full text-xs">
                <thead className="sticky top-0 glass-table-head border-b border-border text-left text-[#6B7280]">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">{bn ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="py-2 px-3">{bn ? 'পণ্য' : 'Name'}</th>
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="py-2 px-3 text-right">{bn ? 'ক্রয়' : 'Cost'}</th>
                    <th className="py-2 px-3 text-right">{bn ? 'বিক্রয়' : 'Sell'}</th>
                    <th className="py-2 px-3 text-right">{bn ? 'স্টক' : 'Stock'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {parsedRows.slice(0, 100).map((row) => (
                    <tr
                      key={row.rowNo}
                      className={row.error ? 'bg-[#FEF2F2]/70' : row.isDuplicate ? 'bg-[#FFFBEB]/60' : ''}
                    >
                      <td className="py-2 px-3 font-mono text-[#6B7280]">{row.rowNo}</td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {row.error ? (
                          <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {row.error}
                          </span>
                        ) : row.isDuplicate ? (
                          <span className="text-[#B45309] font-medium">
                            {updateExisting
                              ? bn
                                ? 'আপডেট'
                                : 'Update'
                              : bn
                                ? 'স্কিপ'
                                : 'Skip'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {bn ? 'নতুন' : 'New'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#111827] max-w-[200px] truncate">
                        {row.name || '—'}
                      </td>
                      <td className="py-2 px-3 font-mono text-[#4B5563] whitespace-nowrap">
                        {row.sku || '—'}
                      </td>
                      <td className="py-2 px-3 text-[#4B5563] whitespace-nowrap">{row.category}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatMoney(row.costPrice, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatMoney(row.sellingPrice, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatNumber(row.stockQty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedRows.length > 100 && (
                <p className="p-2 text-center text-[11px] text-[#6B7280] border-t border-border">
                  {bn
                    ? `প্রথম ১০০টি সারি দেখানো হচ্ছে (মোট ${parsedRows.length}টি)`
                    : `Showing first 100 of ${parsedRows.length} rows`}
                </p>
              )}
            </div>
          </>
        )}

        {/* Footer actions */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[#6B7280]">
            {stats.readyCount > 0 && (
              <span>
                {bn
                  ? `${stats.readyCount}টি পণ্য ইমপোর্ট হবে (স্টক: ${formatNumber(stats.totalStockUnits)} ইউনিট)`
                  : `${stats.readyCount} products ready to import (${formatNumber(stats.totalStockUnits)} stock units)`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={handleClose}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={importing || stats.readyCount === 0}
              onClick={() => void handleImport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {importing
                ? bn
                  ? 'ইমপোর্ট হচ্ছে...'
                  : 'Importing...'
                : bn
                  ? `ইমপোর্ট করুন (${stats.readyCount})`
                  : `Import (${stats.readyCount})`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
