import * as XLSX from 'xlsx';
import {
  CountRecord,
  MasterLokasiItem,
  MasterSkuItem,
  StockSession,
} from '../types/stockOpname';
import {
  formatDateID,
  formatDateISO,
  formatDateTimeID,
  formatTimeID,
  sanitizeSpreadsheetText,
} from '../lib/utils';

export interface SkuParseResult {
  validItems: Omit<MasterSkuItem, 'id'>[];
  errors: string[];
}

export interface LokasiParseResult {
  validItems: { kode: string; nama: string }[];
  errors: string[];
}

function autoFitColumns(rows: unknown[][]): { wch: number }[] {
  if (rows.length === 0) return [];
  const colWidths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      const clamped = Math.min(Math.max(len + 4, 12), 45);
      if (!colWidths[idx] || clamped > colWidths[idx]) {
        colWidths[idx] = clamped;
      }
    });
  }
  return colWidths.map((wch) => ({ wch }));
}

function makeSheet(aoa: unknown[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = autoFitColumns(aoa);
  // Freeze baris pertama (header)
  ws['!views'] = [{ state: 'frozen', ySplit: 1 }];
  if (aoa.length > 0 && aoa[0].length > 0) {
    const lastCol = XLSX.utils.encode_col(aoa[0].length - 1);
    ws['!autofilter'] = { ref: `A1:${lastCol}${aoa.length}` };
  }
  return ws;
}

export function downloadSkuTemplate(): void {
  const aoa = [
    ['SKU', 'Barcode', 'Nama Produk', 'Satuan', 'Stok Sistem'],
    ['SKU-001', '8992761139012, 18992761139019', 'Air Mineral Botol 600ml', 'PCS', 120],
    ['SKU-002', '8996001300412', 'Kopi Susu Kemasan Kaleng 240ml', 'KLG', 48],
    ['SKU-003', '8998888111223, 28998888111220', 'Mie Instan Goreng Dus', 'DUS', 35],
  ];
  const wb = XLSX.utils.book_new();
  const ws = makeSheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, 'Template Master SKU');
  XLSX.writeFile(wb, 'Template_Master_SKU.xlsx');
}

export function downloadLokasiTemplate(): void {
  const aoa = [
    ['Kode Lokasi', 'Nama/Zona'],
    ['A-01-01', 'Zona A - Rak 01 Tingkat 1'],
    ['A-01-02', 'Zona A - Rak 01 Tingkat 2'],
    ['B-02-01', 'Zona B - Cold Storage'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = makeSheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, 'Template Master Lokasi');
  XLSX.writeFile(wb, 'Template_Master_Lokasi.xlsx');
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const matchedKey = keys.find(
      (k) => k.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === cand,
    );
    if (matchedKey && row[matchedKey] !== undefined && row[matchedKey] !== null) {
      return String(row[matchedKey]).trim();
    }
  }
  return '';
}

export async function parseMasterSkuFile(
  file: File,
  existingMasterSkus: MasterSkuItem[],
): Promise<SkuParseResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    return { validItems: [], errors: ['File tidak memiliki sheet yang valid.'] };
  }
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
  });
  if (rows.length === 0) {
    return { validItems: [], errors: ['File kosong atau tidak memiliki baris data.'] };
  }

  const errors: string[] = [];
  const parsedMap = new Map<string, Omit<MasterSkuItem, 'id'>>();
  // Map barcode -> { sku, rowNumber } untuk mendeteksi duplikat barcode lintas SKU
  const barcodeOwnerInFile = new Map<string, { sku: string; rowNumber: number }>();

  // Peta barcode eksisting dari database (selain SKU yang sedang di-update oleh file)
  const existingBarcodeOwner = new Map<string, string>();
  for (const m of existingMasterSkus) {
    for (const bc of m.barcodes) {
      const clean = bc.trim().toLowerCase();
      if (clean) existingBarcodeOwner.set(clean, m.sku.trim());
    }
  }

  rows.forEach((row, index) => {
    const excelRowNum = index + 2; // +1 header, +1 index 1-based
    const sku = pickField(row, ['sku', 'kodesku', 'kodebarang']);
    const barcodeRaw = pickField(row, ['barcode', 'barcodes', 'kodebarcode']);
    const nama = pickField(row, ['namaproduk', 'nama', 'namabarang', 'produk']);
    const satuan = pickField(row, ['satuan', 'uom', 'unit']) || 'PCS';
    const stokStr = pickField(row, ['stoksistem', 'stok', 'qty', 'qtysistem']);
    const stokSistem = Number(stokStr.replace(/[^0-9.-]/g, '')) || 0;

    if (!sku && !nama && !barcodeRaw) {
      return; // Abaikan baris kosong
    }

    if (!sku) {
      errors.push(`Baris ${excelRowNum}: Kolom SKU wajib diisi.`);
      return;
    }
    if (!nama) {
      errors.push(`Baris ${excelRowNum} (SKU ${sku}): Kolom Nama Produk wajib diisi.`);
      return;
    }

    const barcodes = Array.from(
      new Set(
        barcodeRaw
          .split(',')
          .map((b) => b.trim())
          .filter(Boolean),
      ),
    );

    // Validasi barcode bentrok di dalam file maupun dengan SKU berbeda di Master
    for (const bc of barcodes) {
      const bcKey = bc.toLowerCase();
      const fileOwner = barcodeOwnerInFile.get(bcKey);
      if (fileOwner && fileOwner.sku.toLowerCase() !== sku.toLowerCase()) {
        errors.push(
          `Baris ${excelRowNum} (SKU ${sku}): Barcode "${bc}" sudah dipakai oleh SKU "${fileOwner.sku}" pada baris ${fileOwner.rowNumber}.`,
        );
      } else if (!fileOwner) {
        barcodeOwnerInFile.set(bcKey, { sku, rowNumber: excelRowNum });
      }

      const dbOwner = existingBarcodeOwner.get(bcKey);
      if (dbOwner && dbOwner.toLowerCase() !== sku.toLowerCase()) {
        errors.push(
          `Baris ${excelRowNum} (SKU ${sku}): Barcode "${bc}" sudah terdaftar pada SKU "${dbOwner}" di Master SKU.`,
        );
      }
    }

    const existingInMap = parsedMap.get(sku.toLowerCase());
    if (existingInMap) {
      existingInMap.barcodes = Array.from(new Set([...existingInMap.barcodes, ...barcodes]));
      existingInMap.nama = nama;
      existingInMap.satuan = satuan;
      existingInMap.stokSistem = stokSistem;
    } else {
      parsedMap.set(sku.toLowerCase(), {
        sku,
        barcodes,
        nama,
        satuan,
        stokSistem: Math.max(0, stokSistem),
      });
    }
  });

  if (errors.length > 0) {
    return { validItems: [], errors };
  }

  return {
    validItems: Array.from(parsedMap.values()),
    errors: [],
  };
}

export async function parseMasterLokasiFile(file: File): Promise<LokasiParseResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    return { validItems: [], errors: ['File tidak memiliki sheet yang valid.'] };
  }
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
  });
  if (rows.length === 0) {
    return { validItems: [], errors: ['File kosong atau tidak memiliki baris data.'] };
  }

  const errors: string[] = [];
  const map = new Map<string, { kode: string; nama: string }>();

  rows.forEach((row, index) => {
    const excelRowNum = index + 2;
    const kode = pickField(row, ['kodelokasi', 'kode', 'lokasi', 'rak']);
    const nama = pickField(row, ['namazona', 'nama', 'zona', 'deskripsi', 'keterangan']);
    if (!kode && !nama) return;
    if (!kode) {
      errors.push(`Baris ${excelRowNum}: Kolom Kode Lokasi wajib diisi.`);
      return;
    }
    map.set(kode.toLowerCase(), {
      kode,
      nama: nama || kode,
    });
  });

  if (errors.length > 0) {
    return { validItems: [], errors };
  }
  return { validItems: Array.from(map.values()), errors: [] };
}

export function exportStockOpnameExcel(params: {
  session: StockSession | null;
  filteredCounts: CountRecord[];
  masterSkus: MasterSkuItem[];
  filterSummary: {
    petugas?: string;
    lokasi?: string;
  };
}): void {
  const { session, filteredCounts, masterSkus, filterSummary } = params;
  const now = Date.now();
  const safeSessionName = (session?.nama || 'Semua_Sesi')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `StockOpname_${safeSessionName}_${formatDateISO(now)}.xlsx`;

  // 1. Sheet Detail
  const detailRows: unknown[][] = [
    [
      'Tanggal',
      'Jam',
      'Petugas',
      'Lokasi',
      'SKU',
      'Barcode yang Discan',
      'Nama Produk',
      'Satuan',
      'Qty',
      'Status',
    ],
    ...filteredCounts.map((c) => [
      formatDateID(c.updatedAt),
      formatTimeID(c.updatedAt),
      sanitizeSpreadsheetText(c.userName),
      sanitizeSpreadsheetText(c.lokasi),
      sanitizeSpreadsheetText(c.sku),
      sanitizeSpreadsheetText(c.barcodeScanned || '-'),
      sanitizeSpreadsheetText(c.namaProduk),
      sanitizeSpreadsheetText(c.satuan),
      c.qty,
      c.status,
    ]),
  ];

  // 2. Sheet Rekap per SKU
  const skuMap = new Map<
    string,
    { sku: string; barcode: string; nama: string; totalQty: number; locations: Set<string> }
  >();
  const masterBySku = new Map<string, MasterSkuItem>();
  masterSkus.forEach((m) => masterBySku.set(m.sku.toLowerCase(), m));

  for (const c of filteredCounts) {
    const key = c.sku.toLowerCase();
    const master = masterBySku.get(key);
    const existing = skuMap.get(key);
    if (existing) {
      existing.totalQty += c.qty;
      existing.locations.add(c.lokasi);
    } else {
      skuMap.set(key, {
        sku: c.sku,
        barcode: master ? master.barcodes.join(', ') : c.barcodeScanned,
        nama: master ? master.nama : c.namaProduk,
        totalQty: c.qty,
        locations: new Set([c.lokasi]),
      });
    }
  }
  const rekapSkuRows: unknown[][] = [
    ['SKU', 'Barcode', 'Nama Produk', 'Total Qty', 'Jumlah Lokasi'],
    ...Array.from(skuMap.values()).map((r) => [
      sanitizeSpreadsheetText(r.sku),
      sanitizeSpreadsheetText(r.barcode || '-'),
      sanitizeSpreadsheetText(r.nama),
      r.totalQty,
      r.locations.size,
    ]),
  ];

  // 3. Sheet Rekap per Lokasi
  const lokMap = new Map<string, { lokasi: string; skus: Set<string>; totalQty: number }>();
  for (const c of filteredCounts) {
    const key = c.lokasi.toLowerCase();
    const existing = lokMap.get(key);
    if (existing) {
      existing.skus.add(c.sku.toLowerCase());
      existing.totalQty += c.qty;
    } else {
      lokMap.set(key, {
        lokasi: c.lokasi,
        skus: new Set([c.sku.toLowerCase()]),
        totalQty: c.qty,
      });
    }
  }
  const rekapLokasiRows: unknown[][] = [
    ['Lokasi', 'Jumlah SKU', 'Total Qty'],
    ...Array.from(lokMap.values()).map((r) => [
      sanitizeSpreadsheetText(r.lokasi),
      r.skus.size,
      r.totalQty,
    ]),
  ];

  // 4. Sheet Selisih
  const countedQtyBySku = new Map<string, number>();
  for (const c of filteredCounts) {
    const key = c.sku.toLowerCase();
    countedQtyBySku.set(key, (countedQtyBySku.get(key) ?? 0) + c.qty);
  }

  const selisihRows: unknown[][] = [
    ['SKU', 'Barcode', 'Nama', 'Stok Sistem', 'Hasil Hitung', 'Selisih'],
  ];
  const seenSkuKeys = new Set<string>();
  for (const m of masterSkus) {
    const key = m.sku.toLowerCase();
    seenSkuKeys.add(key);
    const hasilHitung = countedQtyBySku.get(key) ?? 0;
    const selisih = hasilHitung - m.stokSistem;
    selisihRows.push([
      sanitizeSpreadsheetText(m.sku),
      sanitizeSpreadsheetText(m.barcodes.join(', ') || '-'),
      sanitizeSpreadsheetText(m.nama),
      m.stokSistem,
      hasilHitung,
      selisih,
    ]);
  }
  // Sertakan SKU tidak terdaftar yang ikut terhitung
  for (const [key, r] of skuMap.entries()) {
    if (!seenSkuKeys.has(key)) {
      selisihRows.push([
        sanitizeSpreadsheetText(r.sku),
        sanitizeSpreadsheetText(r.barcode || '-'),
        sanitizeSpreadsheetText(r.nama),
        0,
        r.totalQty,
        r.totalQty,
      ]);
    }
  }

  // 5. Sheet Belum Terhitung
  const belumTerhitungRows: unknown[][] = [
    ['SKU', 'Barcode', 'Nama Produk', 'Satuan', 'Stok Sistem'],
    ...masterSkus
      .filter((m) => !countedQtyBySku.has(m.sku.toLowerCase()))
      .map((m) => [
        sanitizeSpreadsheetText(m.sku),
        sanitizeSpreadsheetText(m.barcodes.join(', ') || '-'),
        sanitizeSpreadsheetText(m.nama),
        sanitizeSpreadsheetText(m.satuan),
        m.stokSistem,
      ]),
  ];

  // 6. Sheet Info Sesi
  const uniqueStaff = new Set(filteredCounts.map((c) => c.userId));
  const infoSesiRows: unknown[][] = [
    ['Informasi', 'Nilai'],
    ['Nama Sesi', session?.nama || 'Semua Sesi'],
    ['Gudang / Area', session?.gudang || '-'],
    ['Tanggal Sesi', session?.tanggal || '-'],
    ['Status Sesi', session?.status || '-'],
    ['Jumlah Petugas Berkontribusi', uniqueStaff.size],
    ['Filter Petugas Aktif', filterSummary.petugas || 'Semua Petugas'],
    ['Filter Lokasi Aktif', filterSummary.lokasi || 'Semua Lokasi'],
    ['Total Baris Input', filteredCounts.length],
    ['Waktu Export', formatDateTimeID(now)],
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeSheet(detailRows), 'Detail');
  XLSX.utils.book_append_sheet(wb, makeSheet(rekapSkuRows), 'Rekap per SKU');
  XLSX.utils.book_append_sheet(wb, makeSheet(rekapLokasiRows), 'Rekap per Lokasi');
  XLSX.utils.book_append_sheet(wb, makeSheet(selisihRows), 'Selisih');
  XLSX.utils.book_append_sheet(wb, makeSheet(belumTerhitungRows), 'Belum Terhitung');
  XLSX.utils.book_append_sheet(wb, makeSheet(infoSesiRows), 'Info Sesi');

  XLSX.writeFile(wb, filename);
}
