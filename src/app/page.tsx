"use client";
import { supabase } from '@/lib/supabase';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  ShoppingCart, Search, Package, Trash2, Plus, Upload, 
  Download, LogOut, Home, BarChart3, Users, X,
  Printer, Send, Mail, Banknote, Smartphone, Settings, Camera
} from 'lucide-react';
// @ts-ignore
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import Barcode128ScannerModal from './Barcode128ScannerModal';

const CATEGORIES = ['Bikini', 'Clothing', 'Accessories', 'Bags', 'Consignment', 'Other'];

function formatDateWithOrdinal(dateInput: any) {
  if (!dateInput) return '';

  let date: Date;

  if (dateInput instanceof Date) {
    date = dateInput;
  } else if (typeof dateInput === 'string') {
    if (dateInput.includes('/')) {
      const parts = dateInput.split('/');
      if (parts.length === 3) {
        date = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
      } else {
        date = new Date(dateInput);
      }
    } else {
      date = new Date(dateInput);
    }
  } else {
    date = new Date(dateInput);
  }

  if (isNaN(date.getTime())) {
    return String(dateInput);
  }

  const day = date.getDate();
  const month = date.toLocaleString('en-US', { month: 'short' });
  const year = date.getFullYear();

  let suffix = 'th';
  if (day % 10 === 1 && day !== 11) suffix = 'st';
  else if (day % 10 === 2 && day !== 12) suffix = 'nd';
  else if (day % 10 === 3 && day !== 13) suffix = 'rd';

  return `${month} ${day}<sup>${suffix}</sup>, ${year}`;
}

const APP_VERSION = "v3.1";
const COPYRIGHT_YEAR = "2026";
const AUTHOR_NAME = "Bram Pungky";
const LOGO_URL = "/logo-maha.png"; // Sesuaikan dengan path file logo Anda di folder public/
const BG_PHOTO_URL = "/bg-login.jpg"; // Sesuaikan dengan path foto latar Anda di folder public/

type SaleTargetType = "category" | "item" | "item_part_color" | "sku";

export type PromoDiscountType = "percent" | "rp" | "sale";

export type SalePromotion = {
  id: string;
  name: string;
  start_date: string;
  end_date?: string | null;
  discount_type: PromoDiscountType;
  discount_value: number;
  target_type: SaleTargetType;
  skus?: string[] | null;
  items?: string[] | null;
  item_part_color?: string[] | null;
  categories?: string[] | null;
  outlets?: string[] | null;
  is_active: boolean;
};

export default function POSMahaManagement() {
  const [selectedOutlet, setSelectedOutlet] = useState('Maha Lembongan');
  const [outletsList, setOutletsList] = useState<any[]>([]);

  // State untuk modal Tambah Cabang
  const [isAddOutletOpen, setIsAddOutletOpen] = useState(false);
  const [newOutletName, setNewOutletName] = useState("");
  const [newOutletAddress, setNewOutletAddress] = useState("");
  const [isSubmittingOutlet, setIsSubmittingOutlet] = useState(false);

  const [activeTab, setActiveTab] = useState("pos");
  const [products, setProducts] = useState<any[]>([]);
  const [cart, setCart] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [salesHistory, setSalesHistory] = useState<any[]>([]);
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState(0);
  const [itemDiscType, setItemDiscType] = useState('percent');
  const [itemDiscValue, setItemDiscValue] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cashless');
  const [customer, setCustomer] = useState({ name: '', contact: '', email: '' });

  const displayedProducts = products.filter(product => {
    if (selectedOutlet === 'ALL') return true;
    return product.outlet_name === selectedOutlet;
  });

  const getItemUnitPrice = (item: any): number => {
    return Number(item?.price ?? item?.Price ?? 0) || 0;
  };

  const getItemDiscountType = (item: any): "rp" | "percent" | "sale" => {
    const t = item?.itemDiscType ?? item?.discountType ?? "percent";
    if (t === "sale") return "sale";
    if (t === "rp" || t === "nominal") return "rp";
    return "percent";
  };

  const getItemDiscountValue = (item: any): string | number => {
    const val = item?.itemDiscValue ?? item?.discountValue ?? 0;
    return val;
  };

  const subtotalGross = cart.reduce((acc, item) => {
    const unitPrice = Number(item?.Price ?? item?.price ?? 0) || 0;
    const qty = Math.max(1, parseInt(item?.qty ?? item?.quantity ?? 1, 10) || 1);
    return acc + unitPrice * qty;
  }, 0);

  const getItemBaseOrPromoPrice = (item: any): number => {
    if (item?.discountedPrice !== undefined && item?.discountedPrice !== null) {
      return Math.max(0, Number(item.discountedPrice) || 0);
    }
    return Math.max(0, getItemUnitPrice(item));
  };

  const calculateItemDiscountTotal = (
    item: any,
    nextType?: PromoDiscountType,
    nextRawVal?: string | number
  ) => {
    const basePrice = getItemBaseOrPromoPrice(item);
    const qty = Math.max(0, Number(item.qty || item.quantity || 1) || 0);
    const type: PromoDiscountType = nextType ?? getItemDiscountType(item);
    const rawVal = nextRawVal !== undefined ? nextRawVal : getItemDiscountValue(item);

    if (rawVal === "" || rawVal === "-") return 0;

    const numVal = Number(parseFloat(String(rawVal)));
    if (Number.isNaN(numVal) || basePrice === 0 || qty === 0 || numVal === 0) return 0;

    if (type === "sale") {
      const salePrice = Math.max(0, Math.round(numVal));
      return (basePrice - salePrice) * qty;
    }

    if (type === "percent") {
      const clampedPercent = Math.min(100, numVal);
      const discPerPcs = (basePrice * clampedPercent) / 100;
      return Math.round(discPerPcs * qty);
    }

    const discPerPcs = Math.min(basePrice, numVal);
    return Math.round(discPerPcs * qty);
  };

  const totalItemDiscount = 0;

  const totalItemDiscountA = cart.reduce((sum, item) => {
    const itemDisc = calculateItemDiscountTotal(item);
    return sum + (Number.isNaN(itemDisc) ? 0 : itemDisc);
  }, 0);

  const subtotalNet = cart.reduce((acc, item) => {
    const qty = Math.max(1, parseInt(item?.qty ?? item?.quantity ?? 1, 10) || 1);
    const baseOrPromoPrice =
      item?.discountedPrice !== undefined && item?.discountedPrice !== null
        ? Number(item.discountedPrice)
        : getItemUnitPrice(item);
    return acc + baseOrPromoPrice * qty;
  }, 0);

  const globalDiscountAmount =
    discountType === "percent"
      ? (subtotalNet * Number(discountValue || 0)) / 100
      : Number(discountValue || 0);

  const grandTotalDiscount = totalItemDiscountA + (Number(globalDiscountAmount) || 0);
  const totalFinal = Math.max(0, subtotalNet - grandTotalDiscount);

  // Nominal potongan Rupiah per pcs
  const getItemDiscountAmountPerUnit = (item: any): number => {
    const baseOrPromoPrice =
      item?.discountedPrice !== undefined && item?.discountedPrice !== null
        ? Number(item.discountedPrice)
        : getItemUnitPrice(item);
    const type = getItemDiscountType(item);
    const val = Number(getItemDiscountValue(item)) || 0;

    if (val === 0) return 0;
    if (type === "percent") {
      return Math.round((baseOrPromoPrice * Math.min(100, val)) / 100);
    }
    return Math.round(val);
  };

  const getItemFinalUnitPrice = (item: any): number => {
    const baseOrPromoPrice =
      item?.discountedPrice !== undefined && item?.discountedPrice !== null
        ? Number(item.discountedPrice)
        : getItemUnitPrice(item);
    const manualDisc = getItemDiscountAmountPerUnit(item);
    return Math.max(0, baseOrPromoPrice - manualDisc);
  };

  const getItemSubtotal = (item: any): number => {
    const qty = Number(item?.qty) || 0;
    return getItemFinalUnitPrice(item) * qty;
  };

  const cartGrandTotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + getItemSubtotal(item), 0);
  }, [cart]);

  const removeFromCartByIndex = (index: number) => {
    setCart(prevCart => prevCart.filter((_, i) => i !== index));
  };

  const deleteTransaction = async (saleId: any) => {
    if (!confirm("Apakah Anda yakin ingin menghapus transaksi ini dari database?")) return;

    try {
      const { error } = await supabase
        .from('sales')
        .delete()
        .eq('id', saleId);

      if (error) {
        alert("Gagal menghapus transaksi dari Supabase: " + error.message);
        return;
      }

      setSalesHistory((prev) => prev.filter((s) => s.id !== saleId));
      alert("Transaksi berhasil dihapus secara permanen!");
    } catch (err: any) {
      alert("Terjadi kesalahan: " + err.message);
    }
  };

  const editPaymentMethod = async (id: any, currentMethod: string) => {
    const newMethod = currentMethod === 'Cash' ? 'Cashless' : 'Cash';
    if (window.confirm(`Ubah metode pembayaran ke ${newMethod}?`)) {
      try {
        // 1. Update ke database Supabase berdasarkan id transaksi
        const { error } = await supabase
          .from('sales')
          .update({ method: newMethod }) // atau 'payment_method': newMethod jika kolomnya berbeda
          .eq('id', id);

        if (error) {
          alert("Gagal memperbarui metode pembayaran ke Supabase: " + error.message);
          return;
        }

        // 2. Update state lokal setelah berhasil di database
        setSalesHistory(prev => prev.map(sale => 
          sale.id === id ? { ...sale, method: newMethod } : sale
        ));

        alert(`Metode pembayaran berhasil diubah ke ${newMethod}!`);
      } catch (err: any) {
        alert("Terjadi kesalahan: " + err.message);
      }
    }
  };

  const [shopDetails, setShopDetails] = useState({
    logo: null as string | null,
    address: "Dream Beach Street, Nusa Lembongan",
    phone: "0823 4069 0067",
    ig: "@maha_thelabel"
  });
  const logoInputRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const [staffList, setStaffList] = useState<any[]>([
    { id: 1, name: 'Nila R', pin: '1111', role: 'Staff' },
    { id: 2, name: 'Bram Pungky', pin: '2222', role: 'Staff' },
    { id: 3, name: 'Manager_Maha', pin: '1234', role: 'Manager' }
  ]);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loginPin, setLoginPin] = useState("");
  const [lastActivity, setLastActivity] = useState(Date.now());
  const [showReceipt, setShowReceipt] = useState(false);
  const [lastTransaction, setLastTransaction] = useState<any>(null);
  const [sizeModal, setSizeModal] = useState<{ show: boolean; product: any }>({ show: false, product: null });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeOutlet =
      currentUser?.outlet ||
      currentUser?.outlet_name ||
      currentUser?.cabang ||
      selectedOutlet ||
      "";

  const getCatalogCardPromotion = (
    productOrGroup: any,
    promotions: SalePromotion[],
    outletName: string
  ): SalePromotion | null => {
    // 1. Cek langsung pada objek utama
    const directPromo = getActivePromotionForProduct(productOrGroup, promotions, outletName);
    if (directPromo) return directPromo;

    // 2. Jika kartu mewakili grup varian (misal property variants / sizes / items), cek di dalamnya
    const nestedList =
      productOrGroup?.variants ||
      productOrGroup?.sizes ||
      productOrGroup?.items ||
      [];

    if (Array.isArray(nestedList)) {
      for (const variant of nestedList) {
        const found = getActivePromotionForProduct(variant, promotions, outletName);
        if (found) return found;
      }
    }

    return null;
  };

  // Pengecekan role pengguna yang sedang login
  const userRole = (currentUser?.role || "").toString().toLowerCase().trim();
  const isManager = userRole === 'manager';

  const fetchOutlets = async () => {
    const { data, error } = await supabase
      .from('outlets')
      .select('*')
      .order('name', { ascending: true });

    if (!error && data) {
      setOutletsList(data);
    }
  };

  const [inventoryMode, setInventoryMode] = useState<'product' | 'stock'>('product');
  const [manualSku, setManualSku] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualCategory, setManualCategory] = useState(CATEGORIES[0]);
  const [manualPart, setManualPart] = useState("");
  const [manualColor, setManualColor] = useState("");
  const [manualSize, setManualSize] = useState("");
  const [manualPrice, setManualPrice] = useState<string>("");
  const [manualStock, setManualStock] = useState<string>("");
  const [manualStockSearch, setManualStockSearch] = useState("");

  const [manualOutlet, setManualOutlet] = useState<string>(
    selectedOutlet && selectedOutlet !== "ALL"
      ? selectedOutlet
      : currentUser?.outlet_name || currentUser?.outlet || "Maha Lembongan"
  );

  useEffect(() => {
    if (selectedOutlet && selectedOutlet !== "ALL") {
      setManualOutlet(selectedOutlet);
    }
  }, [selectedOutlet]);

  const handleAddNewOutlet = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isManager) {
      alert("Akses ditolak! Hanya Manager yang berhak menambah cabang baru.");
      return;
    }

    if (!newOutletName.trim()) return;

    const rawInput = newOutletName.trim();

    // 1. Format Nama & Kode
    const formattedName = rawInput.toLowerCase().startsWith('maha')
      ? rawInput.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : `Maha ${rawInput.charAt(0).toUpperCase() + rawInput.slice(1)}`;

    const generatedCode = rawInput.replace(/^maha\s*/i, '').trim().toLowerCase();

    // 2. Insert ke Database Supabase & Ambil Return Data (.select())
    const { data, error } = await supabase
      .from('outlets')
      .insert([{ name: formattedName, code: generatedCode }])
      .select(); // <-- .select() agar Supabase mengembalikan data yang baru dibuat

    if (error) {
      alert("Gagal menambah cabang: " + error.message);
    } else {
      alert(`Cabang "${formattedName}" berhasil ditambahkan!`);
      setNewOutletName('');

      // 3. UPDATE STATE LANGSUNG AGAR DROPDOWN SEKETIKA TERUPDATE!
      if (data && data.length > 0) {
        setOutletsList((prevOutlets) => [...prevOutlets, data[0]]);
      }
      
      // Tetap panggil fetchOutlets untuk memastikan sinkronisasi
      if (typeof fetchOutlets === 'function') fetchOutlets();
    }
  };

  useEffect(() => {
    fetchOutlets();
  }, []);

  const [editingOutlet, setEditingOutlet] = useState<any>(null);

  const handleSaveOutletDetails = async (outletId: number) => {
    if (!editingOutlet) return;

    const { error } = await supabase
      .from('outlets')
      .update({
        address: editingOutlet.address,
        phone: editingOutlet.phone
      })
      .eq('id', outletId);

    if (error) {
      alert("Gagal update detail cabang: " + error.message);
    } else {
      alert("Detail cabang berhasil diperbarui!");
      fetchOutlets(); // Refresh list
      setEditingOutlet(null);
    }
  };

  const getTodayString = () => new Date().toISOString().split('T')[0];

  const [dateRange, setDateRange] = useState('daily');
  const [customStart, setCustomStart] = useState(getTodayString());
  const [customEnd, setCustomEnd] = useState(getTodayString());

  const getFilteredSales = () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const currentDate = now.getDate();

    // Helper untuk membersihkan kata "maha", spasi, dan kapital
    const clean = (str: any) => {
      if (!str) return "";
      return str.toString().toLowerCase().replace(/maha/g, '').replace(/[^a-z0-9]/g, '').trim();
    };

    const userRole = (currentUser?.role || "").toString().toLowerCase().trim();
    
    // Outlet user saat ini
    const rawUserOutlet = currentUser?.outlet || currentUser?.outlet_name || currentUser?.cabang || "";
    const userOutletClean = clean(rawUserOutlet);

    // Outlet yang dipilih di dropdown
    const selectedClean = clean(selectedOutlet);

    return salesHistory.filter((sale: any) => {
      // 1. Ambil nama outlet dari transaksi
      const rawSaleOutlet = sale.outlet_name || sale.outlet || sale.cabang || sale.branch || "";
      const saleOutletClean = clean(rawSaleOutlet);

      // 2. FILTER CABANG (Sangat Fleksibel)
      if (userRole === 'staff' || userRole === 'admin') {
        // Staff / Admin: Jika transaksi punya outlet, harus cocok dengan user
        if (userOutletClean && saleOutletClean) {
          if (!saleOutletClean.includes(userOutletClean) && !userOutletClean.includes(saleOutletClean)) {
            return false;
          }
        }
      } else {
        // Manager / General Staff: Jika memilih cabang spesifik di dropdown
        if (selectedOutlet && selectedOutlet !== 'ALL') {
          if (selectedClean && saleOutletClean) {
            if (!saleOutletClean.includes(selectedClean) && !selectedClean.includes(saleOutletClean)) {
              return false;
            }
          }
        }
      }

      // 3. FILTER TANGGAL
      const rawDate = sale.date || sale.created_at;
      if (!rawDate) return false;

      let saleDateObj: Date;
      if (typeof rawDate === 'string' && rawDate.includes('/')) {
        const parts = rawDate.split('/');
        if (parts.length === 3) {
          if (Number(parts[0]) > 12) {
            saleDateObj = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
          } else {
            saleDateObj = new Date(rawDate);
          }
        } else {
          saleDateObj = new Date(rawDate);
        }
      } else {
        saleDateObj = new Date(rawDate);
      }

      if (isNaN(saleDateObj.getTime())) return false;

      if (dateRange === 'daily') {
        return (
          saleDateObj.getFullYear() === currentYear &&
          saleDateObj.getMonth() === currentMonth &&
          saleDateObj.getDate() === currentDate
        );
      }

      if (dateRange === 'monthly') {
        return (
          saleDateObj.getFullYear() === currentYear &&
          saleDateObj.getMonth() === currentMonth
        );
      }

      if (dateRange === 'custom') {
        if (!customStart || !customEnd) return false;
        const start = new Date(customStart);
        const end = new Date(customEnd);
        start.setHours(0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);
        return saleDateObj >= start && saleDateObj <= end;
      }

      return false;
    });
  };

  const fetchProductsFromSupabase = async () => {
    try {
      const { data: productsData, error: prodErr } = await supabase.from('products').select('*');
      if (!prodErr && productsData) {
        setProducts(productsData);
      }

      const { data: staffData, error: staffErr } = await supabase.from('staff').select('*');
      if (!staffErr && staffData) {
        setStaffList(staffData);
      }

      const { data: salesData, error: salesErr } = await supabase
        .from('sales')
        .select('*')
        .order('created_at', { ascending: false });

      if (!salesErr && salesData) {
        setSalesHistory(salesData);
      }

      const fetchSettings = async () => {
        const { data } = await supabase
          .from('shop_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle();

        if (data) {
          setShopDetails({
            logo: data.logo || null,
            address: data.address || '',
            phone: data.phone || '',
            ig: data.ig || ''
          });
        }
      };

      fetchSettings();

    } catch (err) {
      console.error("Error fetching data from Supabase:", err);
    }
  };

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<"inventory" | "pos">("inventory");

  const getItemSku = (item: any): string =>
  (item?.sku ?? item?.SKU ?? item?.kode_sku ?? "-").toString().trim() || "-";

  const getItemSize = (item: any): string =>
    (
      item?.Size ??
      item?.size ??
      item?.Ukuran ??
      item?.ukuran ??
      ""
    )
      .toString()
      .trim();

  const getItemPart = (item: any): string =>
    (
      item?.Part ??
      item?.part ??
      item?.Category ??
      item?.category ??
      ""
    )
      .toString()
      .trim();

  const isSameCartItem = (item: any, skuCode: string, targetIndex?: number) => {
    const cleanTargetSku = (skuCode || "").toString().trim().toLowerCase();
    const itemSku = (item?.sku || "").toString().trim().toLowerCase();
    if (cleanTargetSku && itemSku) {
      return itemSku === cleanTargetSku;
    }
    return targetIndex !== undefined;
  };

  const handleChangeDiscountType = (skuCode: string, nextType: "rp" | "percent", targetIndex?: number) => {
    setCart((prevCart) =>
      prevCart.map((item, idx) => {
        if (!isSameCartItem(item, skuCode, targetIndex === idx ? idx : undefined)) return item;

        const currentVal = Number(getItemDiscountValue(item)) || 0;
        const maxVal = nextType === "percent" ? 100 : getItemUnitPrice(item);
        const clampedVal = Math.min(currentVal, maxVal);
        const updatedDiscountAmount = calculateItemDiscountTotal(item, nextType, clampedVal);

        return {
          ...item,
          discountType: nextType,
          itemDiscType: nextType,
          discountValue: clampedVal,
          itemDiscValue: clampedVal,
          discountAmount: updatedDiscountAmount,
        };
      })
    );
  };

  const handleChangeDiscountValue = (skuCode: string, rawVal: string, targetIndex?: number) => {
    setCart((prevCart) =>
      prevCart.map((item, idx) => {
        if (!isSameCartItem(item, skuCode, targetIndex === idx ? idx : undefined)) return item;

        const type = getItemDiscountType(item);

        if (rawVal === "" || rawVal === "-") {
          const nextDraft = type === "percent" && rawVal === "-" ? "" : rawVal;
          return {
            ...item,
            discountValue: nextDraft,
            itemDiscValue: nextDraft,
            discountAmount: 0,
          };
        }

        const parsed = parseFloat(rawVal);
        if (Number.isNaN(parsed)) {
          return {
            ...item,
            discountValue: 0,
            itemDiscValue: 0,
            discountAmount: 0,
          };
        }

        if (type === "percent") {
          const clampedPercent = Math.min(100, Math.max(0, Number(parsed.toFixed(2))));
          return {
            ...item,
            discountValue: clampedPercent,
            itemDiscValue: clampedPercent,
            discountAmount: calculateItemDiscountTotal(item, type, clampedPercent),
          };
        }

        const maxRp = getItemUnitPrice(item);
        if (parsed > maxRp) {
          return {
            ...item,
            discountValue: maxRp,
            itemDiscValue: maxRp,
            discountAmount: calculateItemDiscountTotal(item, type, maxRp),
          };
        }

        return {
          ...item,
          discountValue: rawVal,
          itemDiscValue: rawVal,
          discountAmount: calculateItemDiscountTotal(item, type, rawVal),
        };
      })
    );
  };

  const handleUpdateItemDiscount = (skuCode: string, rawDiscount: string) => {
    const numericDiscount = Math.max(0, parseInt(rawDiscount, 10) || 0);

    setCart((prevCart) =>
      prevCart.map((item) => {
        const sameSku =
          (item.sku || "").toString().trim().toLowerCase() ===
          skuCode.trim().toLowerCase();
        if (!sameSku) return item;

        const maxAllowed = getItemUnitPrice(item);
        const safeDiscount = Math.min(numericDiscount, maxAllowed);

        return {
          ...item,
          discount: safeDiscount,
        };
      })
    );
  };

  useEffect(() => {
    fetchProductsFromSupabase();
  }, []);  

  // Fungsi load setting cabang dari Supabase
  const fetchShopSettings = async (targetOutlet: string) => {
    if (!targetOutlet || targetOutlet === 'ALL') return;

    const { data, error } = await supabase
      .from('shop_settings')
      .select('*')
      .eq('outlet_name', targetOutlet)
      .single();

    if (data) {
      setShopDetails({
        logo: data.logo || '',
        address: data.address || '',
        phone: data.phone || '',
        ig: data.ig || ''
      });
    } else {
      // Jika cabang baru belum memiliki pengaturan
      setShopDetails({ logo: '', address: '', phone: '', ig: '' });
    }
  };

  const findProductBySku = (skuInput: string, outletName?: string) => {
    const cleanSku = skuInput.trim().toLowerCase();
    if (!cleanSku) return null;

    const cleanOutlet = (outletName || "").trim().toLowerCase();

    return (
      products.find((p) => {
        const skuMatch = (p.sku || "").toString().trim().toLowerCase() === cleanSku;
        if (!skuMatch) return false;

        if (cleanOutlet && cleanOutlet !== "all") {
          return (p.outlet_name || "").toString().trim().toLowerCase() === cleanOutlet;
        }
        return true;
      }) || null
    );
  };

  const getItemDiscountNotes = (
    it: any,
    allItems?: any[],
    transactionTotal?: number
  ): string[] => {
    const calcItemData = (item: any) => {
      const qty = Math.max(1, Number(item?.qty || 1));
      const unitPrice = Math.max(0, Number(item?.Price ?? item?.price ?? 0) || 0);

      const rawDiscPrice =
        item?.discountedPrice !== undefined &&
        item?.discountedPrice !== null &&
        item?.discountedPrice !== "" &&
        !Number.isNaN(Number(item.discountedPrice))
          ? Number(item.discountedPrice)
          : null;

      let saleDiffPerUnit = 0;
      let totalSaleDiff = 0;
      if (rawDiscPrice !== null && unitPrice > 0 && rawDiscPrice !== unitPrice) {
        saleDiffPerUnit = unitPrice - rawDiscPrice;
        totalSaleDiff = Math.round(saleDiffPerUnit * qty);
      }

      const discTypeRaw = String(
        item?.itemDiscType ?? item?.discountType ?? item?.promoDiscountType ?? ""
      ).toLowerCase();
      const isNominal = discTypeRaw === "rp" || discTypeRaw === "nominal";

      const hasManualItemDisc =
        item?.itemDiscValue !== undefined &&
        item?.itemDiscValue !== null &&
        item?.itemDiscValue !== "" &&
        Number(parseFloat(String(item.itemDiscValue))) !== 0;

      const rawDiscVal = hasManualItemDisc
        ? Number(parseFloat(String(item.itemDiscValue)))
        : item?.discountValue !== undefined &&
            item?.discountValue !== null &&
            item?.discountValue !== "" &&
            Number(parseFloat(String(item.discountValue))) !== 0
          ? Number(parseFloat(String(item.discountValue)))
          : item?.promoDiscountValue !== undefined &&
              item?.promoDiscountValue !== null &&
              item?.promoDiscountValue !== "" &&
              Number(parseFloat(String(item.promoDiscountValue))) !== 0
            ? Number(parseFloat(String(item.promoDiscountValue)))
            : 0;

      let extraDisc = 0;
      let showExtraAsPercent = false;

      if (!Number.isNaN(rawDiscVal) && rawDiscVal !== 0) {
        const fullGross = unitPrice * qty;
        const baseAfterSale = Math.max(0, (unitPrice - Math.max(0, saleDiffPerUnit)) * qty);
        const discFromOriginal = isNominal
          ? Math.round(rawDiscVal * qty)
          : Math.round((fullGross * Math.min(100, rawDiscVal)) / 100);

        const isSameAsSale =
          !hasManualItemDisc &&
          totalSaleDiff > 0 &&
          Math.abs(totalSaleDiff - discFromOriginal) <= 1;

        if (!isSameAsSale) {
          extraDisc = isNominal
            ? Math.round(rawDiscVal * qty)
            : Math.round((baseAfterSale * Math.min(100, rawDiscVal)) / 100);
          showExtraAsPercent = !isNominal;
        }
      }

      const netBeforeGlobal = Math.max(0, unitPrice * qty - totalSaleDiff - extraDisc);
      return {
        totalSaleDiff,
        extraDisc,
        rawDiscVal,
        showExtraAsPercent,
        netBeforeGlobal,
      };
    };

    const current = calcItemData(it);
    const notes: string[] = [];

    // 1. Potongan / Penyesuaian Sale
    if (current.totalSaleDiff > 0) {
      notes.push(`Sale: -Rp ${current.totalSaleDiff.toLocaleString("id-ID")}`);
    } else if (current.totalSaleDiff < 0) {
      notes.push(`Sale: +Rp ${Math.abs(current.totalSaleDiff).toLocaleString("id-ID")}`);
    }

    // 2. Diskon manual per item
    if (current.extraDisc > 0) {
      notes.push(
        current.showExtraAsPercent
          ? `Disc (${current.rawDiscVal}%): -Rp ${current.extraDisc.toLocaleString("id-ID")}`
          : `Disc: -Rp ${current.extraDisc.toLocaleString("id-ID")}`
      );
    } else if (current.extraDisc < 0) {
      notes.push(
        current.showExtraAsPercent
          ? `Disc (${current.rawDiscVal}%): +Rp ${Math.abs(current.extraDisc).toLocaleString("id-ID")}`
          : `Disc: +Rp ${Math.abs(current.extraDisc).toLocaleString("id-ID")}`
      );
    }

    // 3. Alokasi proporsional Global Discount ke tiap item (seperti di laporan)
    if (
      Array.isArray(allItems) &&
      allItems.length > 0 &&
      transactionTotal !== undefined &&
      transactionTotal !== null
    ) {
      const itemsCalc = allItems.map((item) => ({
        ref: item,
        ...calcItemData(item),
      }));

      const totalNetBeforeGlobal = itemsCalc.reduce(
        (sum, x) => sum + x.netBeforeGlobal,
        0
      );
      const totalGlobalDiff = Math.round(totalNetBeforeGlobal - Number(transactionTotal));

      if (Math.abs(totalGlobalDiff) > 1 && totalNetBeforeGlobal > 0) {
        const idx = itemsCalc.findIndex((x) => x.ref === it);
        const targetIdx = idx >= 0 ? idx : 0;

        // Hitung bagian tiap item & pastikan sisa pembulatan masuk ke item terakhir yang bernilai > 0
        const shares = itemsCalc.map((x) =>
          Math.round((totalGlobalDiff * x.netBeforeGlobal) / totalNetBeforeGlobal)
        );
        const sumShares = shares.reduce((a, b) => a + b, 0);
        const lastEligibleIdx = [...itemsCalc]
          .map((x, i) => (x.netBeforeGlobal > 0 ? i : -1))
          .filter((i) => i >= 0)
          .pop();

        if (lastEligibleIdx !== undefined) {
          shares[lastEligibleIdx] += totalGlobalDiff - sumShares;
        }

        const itemGlobalShare = shares[targetIdx] || 0;
        const pct = Number(
          ((Math.abs(itemGlobalShare) / current.netBeforeGlobal) * 100).toFixed(1)
        );

        if (itemGlobalShare > 0) {
          notes.push(
            pct > 0
              ? `Disc (${pct}%): -Rp ${itemGlobalShare.toLocaleString("id-ID")}`
              : `Disc: -Rp ${itemGlobalShare.toLocaleString("id-ID")}`
          );
        } else if (itemGlobalShare < 0) {
          notes.push(
            pct > 0
              ? `Disc (-${pct}%): +Rp ${Math.abs(itemGlobalShare).toLocaleString("id-ID")}`
              : `Disc: +Rp ${Math.abs(itemGlobalShare).toLocaleString("id-ID")}`
          );
        }
      }
    }

    return notes;
  };

  const handlePosBarcodeScan = (scannedCode: string) => {
    const cleanSku = scannedCode.trim();
    if (!cleanSku) return;

    const activePosOutlet =
      selectedOutlet && selectedOutlet !== "ALL"
        ? selectedOutlet
        : currentUser?.outlet_name || currentUser?.outlet || "";

    const matchedProduct = findProductBySku(cleanSku, activePosOutlet);

    if (!matchedProduct) {
      alert(
        `SKU "${cleanSku}" tidak ditemukan${
          activePosOutlet ? ` di cabang ${activePosOutlet}` : ""
        }.`
      );
      return;
    }

    const availableStock = parseInt(matchedProduct.Total ?? matchedProduct.stock ?? 0, 10);
    if (availableStock <= 0) {
      alert(`Stok SKU "${matchedProduct.sku}" (${matchedProduct.Item || matchedProduct.name || "-"}) habis!`);
      return;
    }

    const numericPrice = Number(matchedProduct.Price ?? matchedProduct.price ?? 0) || 0;
    const itemName = matchedProduct.Item || matchedProduct.name || matchedProduct.sku;
    const normalizedSku = (matchedProduct.sku || cleanSku).toString().trim();
    const partVal = matchedProduct.Part ?? matchedProduct.part ?? "";
    const sizeVal = (
      matchedProduct.Size ??
      matchedProduct.size ??
      matchedProduct.selectedSize ??
      matchedProduct.Ukuran ??
      matchedProduct.ukuran ??
      ""
    )
      .toString()
      .trim();
    const colorVal = matchedProduct.Color ?? matchedProduct.color ?? "";

    setCart((prevCart) => {
      const existingIndex = prevCart.findIndex(
        (item) =>
          (item.sku || "").toString().trim().toLowerCase() === normalizedSku.toLowerCase()
      );

      if (existingIndex > -1) {
        const currentQty = parseInt(prevCart[existingIndex].qty || 1, 10);
        if (currentQty + 1 > availableStock) {
          alert(`Stok SKU "${normalizedSku}" maksimal hanya ${availableStock} pcs!`);
          return prevCart;
        }
        const updated = [...prevCart];
        updated[existingIndex] = {
          ...updated[existingIndex],
          qty: currentQty + 1,
        };
        return updated;
      }

      return [
        ...prevCart,
        {
          ...matchedProduct,
          id: matchedProduct.id,
          sku: normalizedSku,
          Item: itemName,
          name: itemName,
          Price: numericPrice,
          price: numericPrice,
          Part: partVal,
          part: partVal,
          size: sizeVal,
          Size: sizeVal,
          selectedSize: sizeVal,
          Color: colorVal,
          color: colorVal,
          discount: 0,
          Total: availableStock,
          qty: 1,
          discountType: "percent" as "rp" | "percent",
          discountValue: 0,
        },
      ];
    });
  };

  // Jalankan ulang setiap kali pilihan cabang berubah
  useEffect(() => {
    const currentBranch = selectedOutlet !== 'ALL' 
      ? selectedOutlet 
      : (currentUser?.outlet || 'Maha Lembongan');

    fetchShopSettings(currentBranch);
  }, [selectedOutlet, currentUser]);

  const handlePrint = () => {
    if (!receiptRef.current) return;
    const printContent = receiptRef.current.innerHTML;
    const win = window.open('', '', 'height=700,width=500');
    if (!win) return;

    win.document.write(`
      <html>
        <head>
          <title>Print Struk</title>
          <style>
            @page { margin: 0; size: 58mm auto; }
            * {
              box-sizing: border-box;
              color: #000000 !important;
            }
            html, body {
              width: 58mm;
              margin: 0;
              padding: 0;
              font-family: 'Courier New', Courier, monospace;
              font-size: 10.5px;
              line-height: 1.25;
              color: #000000 !important;
              background: #ffffff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .receipt-wrapper {
              width: 58mm;
              padding: 5px;
              overflow: hidden;
            }
            .receipt-wrapper > div {
              padding: 6px 2px !important;
              border-radius: 0 !important;
              background: #ffffff !important;
              border: none !important;
              box-shadow: none !important;
            }
            .receipt-wrapper img {
              display: block;
              margin: 0 auto 8px auto;
              max-width: 75%;
              height: auto;
            }
            .receipt-wrapper p,
            .receipt-wrapper div,
            .receipt-wrapper span {
              max-width: 100%;
              word-wrap: break-word;
            }
            .receipt-wrapper .text-center { text-align: center; }
            .receipt-wrapper .flex {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 4px;
            }

            /* 1. Hilangkan garis di blok header/alamat toko & kembalikan ukuran font normal */
            .receipt-wrapper .text-center.border-b,
            .receipt-wrapper .text-center .border-b {
              border-bottom: none !important;
              padding-bottom: 0px !important;
              margin-bottom: 0px !important;
              font-size: 10.5px !important;
              white-space: normal !important;
            }
            .receipt-wrapper .text-center span,
            .receipt-wrapper .text-center p,
            .receipt-wrapper .text-center div {
              font-size: 10.5px !important;
              white-space: normal !important;
            }

            /* 2. Hanya baris nomor struk & tanggal (.flex.border-b) yang 1 baris, ukuran pas 8.5px */
            .receipt-wrapper .flex.border-b,
            .receipt-wrapper .receipt-meta-line {
              border-top: none !important;
              border-bottom: 1px dashed #000000 !important;
              padding-top: 0px !important;
              padding-bottom: 4px !important;
              margin-top: 6px !important;
              margin-bottom: 6px !important;
              font-size: 8.5px !important;
              white-space: nowrap !important;
            }
            .receipt-wrapper .flex.border-b span,
            .receipt-wrapper .receipt-meta-line span {
              font-size: 8.5px !important;
              white-space: nowrap !important;
              letter-spacing: -0.2px !important;
            }

            /* Jarak spasi antar Item I dan Item II */
            .receipt-wrapper .flex-col {
              display: flex;
              flex-direction: column;
              align-items: stretch;
              gap: 2px;
              margin-bottom: 8px !important;
            }
            .receipt-wrapper .flex-col:last-child {
              margin-bottom: 0 !important;
            }
            .receipt-wrapper .pl-2 {
              padding-left: 6px;
            }
            /* Rincian sale/diskon tetap hitam dan font lebih kecil */
            .receipt-wrapper .text-rose-600 {
              color: #000000 !important;
              font-size: 8.5px !important;
              line-height: 1.2 !important;
            }
            /* Blok Subtotal, Discount, TOTAL diberi spasi atas & bawah, isinya tetap rapat */
            .receipt-wrapper .border-dashed:not(.border-b):not(.receipt-meta-line) {
              margin-top: 5px !important;
              margin-bottom: 5px !important;
              padding-top: 4px !important;
              padding-bottom: 4px !important;
              border-top: 1px dashed #000000 !important;
              border-bottom: 1px dashed #000000 !important;
            }
            .receipt-wrapper .border-dashed:not(.border-b):not(.receipt-meta-line) > div {
              margin-top: 0 !important;
              margin-bottom: 0 !important;
              line-height: 1.25 !important;
            }
            /* Payment, Staff, Customer rapat tanpa spasi antar baris */
            .receipt-wrapper p {
              margin: 0 !important;
              padding: 0 !important;
              line-height: 1.2 !important;
            }
            /* Thank you for your purchase diberi spasi atas */
            .receipt-wrapper p.italic,
            .receipt-wrapper .italic {
              margin-top: 14px !important;
            }
            @media print {
              header, footer, .no-print { display: none !important; }
              @page { margin: 0; size: 58mm auto; }
            }
          </style>
        </head>
        <body>
          <div class="receipt-wrapper">${printContent}</div>
        </body>
      </html>
    `);

    win.document.close();
    win.focus();

    setTimeout(() => {
      win.print();
      win.close();
    }, 350);
  };

    const printReceipt = (transaction: any, isDuplicate = false) => {
      const rawItems = transaction?.items;
        let itemsList: any[] = [];
        if (Array.isArray(rawItems)) {
          itemsList = rawItems;
        } else if (typeof rawItems === "string" && rawItems.trim() !== "") {
          try {
            const parsed = JSON.parse(rawItems);
            itemsList = Array.isArray(parsed) ? parsed : [];
          } catch {
            itemsList = [];
          }
        }

      const computedSubtotal =
        Number(transaction?.subtotal) > 0
          ? Number(transaction.subtotal)
          : itemsList.reduce((acc: number, it: any) => {
              const qty = Math.max(1, Number(it?.qty || 1));
              const unitPrice = Math.max(0, Number(it?.Price ?? it?.price ?? 0) || 0);
              return acc + unitPrice * qty;
            }, 0);

      const computedTotal =
        transaction?.total !== undefined && transaction?.total !== null
          ? Number(transaction.total)
          : Math.max(0, computedSubtotal - Number(transaction?.discount || 0));

      const totalDiscountReceipt = Math.round(computedSubtotal - computedTotal);
      const discountDisplay =
        totalDiscountReceipt < 0
          ? `+${Math.abs(totalDiscountReceipt).toLocaleString()}`
          : `-${totalDiscountReceipt.toLocaleString()}`;

      const content = `
        <div style="font-family:'Courier New', Courier, monospace; width:58mm; padding:5px; font-size:11px; line-height:1.2; box-sizing:border-box;">
          ${shopDetails.logo ? `<img src="${shopDetails.logo}" style="display:block;margin:0 auto 10px auto;max-width:80%;height:auto;" />` : `<div style="width:48px;height:48px;background:#000;color:#fff;border-radius:10px;margin:0 auto 10px auto;display:flex;align-items:center;justify-content:center;font-weight:900;">M</div>`}

          <div style="text-align:center;font-weight:900;font-size:14px;">MAHA THE LABEL</div>
          <div style="text-align:center;">
            <div style="font-size:8px;color:#64748b;">${shopDetails.address}</div>
            <div style="font-size:8px;color:#64748b;">${shopDetails.phone}</div>
            <div style="font-size:8px;color:#64748b;font-weight:700;">IG: ${shopDetails.ig}</div>
          </div>

          <div style="text-align:center;margin-top:6px;font-size:7px;color:#64748b;font-weight:900;letter-spacing:0.2em;border-top:1px solid #e2e8f0;padding-top:4px;">
            Store Receipt
          </div>

          ${isDuplicate ? `
            <div style="text-align:center;margin-top:6px;font-size:10px;font-weight:900;color:#64748b;">
              DUPLICATE STRUK
            </div>
          ` : ""}

          <div style="margin-top:8px;border-bottom:1px dashed #000000;padding-bottom:4px;">
            <div style="display:flex;justify-content:space-between;align-items:center;color:#000000;font-size:8px;letter-spacing:-0.2px;white-space:nowrap;">
              <span>${transaction.id}</span>
              <span>${transaction.date} ${transaction.time}</span>
            </div>
          </div>

                  <div style="margin-top:6px;">
                    ${itemsList.map((it: any) => {
                      const formatText = (txt: string) => {
                        if (!txt) return "";
                        return txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase();
                      };
                      const itemName = it.Item || it.name || "Produk";
                      const sku = String(it?.sku || it?.SKU || it?.kode_sku || it?.barcode || "").trim();
                      const part = formatText(it.part || "");
                      const color = formatText(it.color || "");
                      const size = String(it.selectedSize || it.size || "").toUpperCase();
                      const qty = Math.max(1, Number(it?.qty || 1));
                      const lineTotal = (Number(it?.Price ?? it?.price ?? 0) || 0) * qty;

                      const discNotes = getItemDiscountNotes(it, itemsList, computedTotal);
                      const discLineHtml =
                        discNotes.length > 0
                          ? `<div style="font-size:8px;color:#64748b;padding-left:6px;margin-top:1px;line-height:1.15;">${discNotes.join(" · ")}</div>`
                          : "";

                      return `
                        <div style="margin-bottom:5px;">
                          <div style="display:flex;justify-content:space-between;">
                            <div style="flex:1;min-width:0;line-height:1.25;">
                              ${sku ? `<span style="font-size:8px;margin-right:4px;">${sku}</span>` : ""}
                              <strong style="font-weight:900;">${itemName}</strong>
                              <span> ${part} ${color} (${size})</span>
                              <span style="margin-left:4px;color:#6b7280;">x${qty}</span>
                            </div>
                            <div style="font-weight:900;margin-left:6px;">${lineTotal.toLocaleString()}</div>
                          </div>
                          ${discLineHtml}
                        </div>
                      `;
                    }).join("")}
                  </div>

          <div style="margin-top:10px;border-top:1px dashed #e5e7eb;padding-top:8px;">
            <div style="display:flex;justify-content:space-between;">
              <span>Subtotal</span>
              <span>${computedSubtotal.toLocaleString()}</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:#64748b;">
              <span>Discount</span>
              <span>${discountDisplay}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-weight:900;margin-top:6px;">
              <span>TOTAL</span>
              <span>${computedTotal.toLocaleString()}</span>
            </div>
          </div>

          <div style="margin-top:10px;color:#6b7280;font-size:9px;">
            <div>Payment: <strong style="color:#111827;">${transaction.method}</strong></div>
            <div>Staff: <strong style="color:#111827;">${transaction.staff || "-"}</strong></div>
            <div>Customer: <strong style="color:#111827;">${(transaction.customer?.name || "GUEST").toUpperCase()}</strong></div>
          </div>

          <div style="text-align:center;margin-top:12px;font-size:9px;color:#9ca3af;font-style:italic;">
            Thank you for your purchase
          </div>
        </div>
      `;

      const win = window.open('', '', 'height=700,width=500');
      if (!win) return;
      win.document.write(`
        <html>
          <head>
            <title>Print Struk</title>
            <style>
              @page { margin: 0; size: 58mm auto; }
              body { margin:0; padding:0; }
            </style>
          </head>
          <body>${content}</body>
        </html>
      `);
      win.document.close();
      setTimeout(() => {
        win.print();
        win.close();
      }, 300);
    };

  const buildItemPartColorKey = (product: any): string => {
    const itemVal = String(product?.Item || product?.item || product?.name || "").trim();
    const partVal = String(product?.Part || product?.part || "-").trim() || "-";
    const colorVal = String(product?.Color || product?.color || "-").trim() || "-";
    return `${itemVal} | ${partVal} | ${colorVal}`;
  };

  const uniqueItemPartColors = useMemo(() => {
    const set = new Set<string>();
    (products || []).forEach((p: any) => {
      const itemVal = String(p?.Item || p?.item || p?.name || "").trim();
      if (!itemVal) return;
      set.add(buildItemPartColorKey(p));
    });
    return Array.from(set).sort();
  }, [products]);

  const [selectedPromoItemPartColors, setSelectedPromoItemPartColors] = useState<string[]>([]);

  const isPromotionActiveOnDate = (promo: SalePromotion, targetDate = new Date()): boolean => {
    if (!promo.is_active) return false;

    const start = new Date(`${promo.start_date}T00:00:00`);
    if (Number.isNaN(start.getTime())) return false;
    if (targetDate < start) return false;

    // Jika end_date kosong / null → berlaku seterusnya
    if (!promo.end_date || String(promo.end_date).trim() === "") {
      return true;
    }

    const end = new Date(`${promo.end_date}T23:59:59.999`);
    if (Number.isNaN(end.getTime())) return false;

    return targetDate <= end;
  };

  const getPromoPricing = (
    unitPrice: number,
    promo: SalePromotion | null | undefined
  ): {
    finalPrice: number;
    discountAmount: number;
    badgeLabel: string;
  } => {
    const basePrice = Number(unitPrice) || 0;
    if (!promo) {
      return { finalPrice: basePrice, discountAmount: 0, badgeLabel: "" };
    }

    const val = Number(promo.discount_value) || 0;

    if (promo.discount_type === "percent") {
      const discAmount = Math.round((basePrice * val) / 100);
      const finalPrice = Math.max(0, basePrice - discAmount);
      return {
        finalPrice,
        discountAmount: basePrice - finalPrice,
        badgeLabel: `-${val}%`,
      };
    }

    if (promo.discount_type === "sale") {
      const salePrice = Math.max(0, Math.round(val));
      return {
        finalPrice: salePrice,
        discountAmount: basePrice - salePrice, // bisa minus jika salePrice > basePrice
        badgeLabel: `SALE Rp ${salePrice.toLocaleString("id-ID")}`,
      };
    }

    // discount_type === "rp" (nominal potongan, mendukung minus)
    const discAmount = Math.round(val);
    const finalPrice = Math.max(0, basePrice - discAmount);
    return {
      finalPrice,
      discountAmount: discAmount,
      badgeLabel:
        discAmount < 0
          ? `+Rp ${Math.abs(discAmount).toLocaleString("id-ID")}`
          : `-Rp ${discAmount.toLocaleString("id-ID")}`,
    };
  };

  const getActivePromotionForProduct = (
    product: any,
    promotions: SalePromotion[],
    outletName?: string,
    targetDate = new Date()
  ): SalePromotion | null => {
    if (!Array.isArray(promotions)) return null;

    const sku = String(product?.sku || product?.SKU || "").trim().toLowerCase();
    const itemName = String(product?.Item || product?.item || product?.name || "").trim().toLowerCase();
    const categoryName = String(product?.category || product?.Category || "").trim().toLowerCase();
    const normalizedOutlet = String(outletName || "").trim().toLowerCase();

    return (
      promotions.find((promo) => {
        if (!isPromotionActiveOnDate(promo, targetDate)) return false;

        // Filter outlet bila dibatasi
        if (promo.outlets && promo.outlets.length > 0 && !promo.outlets.includes("ALL")) {
          const outletAllowed = promo.outlets.some(
            (o) => String(o).trim().toLowerCase() === normalizedOutlet
          );
          if (!outletAllowed) return false;
        }

        if (promo.target_type === "item_part_color") {
          const prodKey = buildItemPartColorKey(product).toLowerCase();
          return (
            Boolean(String(product?.Item || product?.item || product?.name || "").trim()) &&
            Array.isArray(promo.item_part_color) &&
            promo.item_part_color.some((k) => String(k).trim().toLowerCase() === prodKey)
          );
        }

        if (promo.target_type === "item") {
          return Boolean(itemName) && Array.isArray(promo.items) &&
            promo.items.some((i) => String(i).trim().toLowerCase() === itemName);
        }

        if (promo.target_type === "category") {
          return Boolean(categoryName) && Array.isArray(promo.categories) &&
            promo.categories.some((c) => String(c).trim().toLowerCase() === categoryName);
        }

        return false;
      }) || null
    );
  };

  const [salePromotions, setSalePromotions] = useState<SalePromotion[]>([]);
  const [loadingPromotions, setLoadingPromotions] = useState(false);

  const activePromo = getActivePromotionForProduct(products, salePromotions, activeOutlet);

  const addToCart = (
    product: any,
    selectedPart: string,
    selectedColor: string,
    selectedSize: string,
    discType?: string,
    discValue?: number
  ) => {
    const originalPrice = Number(product.Price || product.price || 0);
    const stokTersedia = parseInt(product.Total || product.Display || 0);

    const cleanPart = (selectedPart || "").toString().trim();
    const cleanColor = (selectedColor || "").toString().trim();
    const cleanSize = (selectedSize || "").toString().trim().toUpperCase();

    const targetOutletForPromo =
      selectedOutlet && selectedOutlet !== "ALL"
        ? selectedOutlet
        : activeOutlet;

    const matchedPromo = getActivePromotionForProduct(
      {
        ...product,
        Part: cleanPart || product.Part,
        Color: cleanColor || product.Color,
      },
      salePromotions,
      targetOutletForPromo
    );

    const hasExplicitDiscount =
      discValue !== undefined &&
      discValue !== null &&
      !Number.isNaN(Number(discValue)) &&
      Number(discValue) !== 0;

    const rawType = hasExplicitDiscount
      ? discType
      : matchedPromo
        ? matchedPromo.discount_type
        : discType || "percent";

    const rawValue = hasExplicitDiscount
      ? Number(discValue)
      : matchedPromo
        ? Number(matchedPromo.discount_value)
        : 0;

    const normalizedType: "rp" | "percent" | "sale" =
      rawType === "sale"
        ? "sale"
        : rawType === "nominal" || rawType === "rp"
          ? "rp"
          : "percent";

    const normalizedValue =
      normalizedType === "sale"
        ? Math.max(0, Number(rawValue) || 0)
        : Number(rawValue) || 0;

    let finalPricePerUnit = originalPrice;
    let unitDisc = 0;

    if (normalizedType === "sale") {
      finalPricePerUnit = Math.max(0, Math.round(normalizedValue));
      unitDisc = originalPrice - finalPricePerUnit;
    } else if (normalizedType === "percent") {
      const clampedPercent = Math.min(100, normalizedValue);
      unitDisc = Math.round((originalPrice * clampedPercent) / 100);
      finalPricePerUnit = Math.max(0, originalPrice - unitDisc);
    } else {
      unitDisc = Math.min(originalPrice, Math.round(normalizedValue));
      finalPricePerUnit = Math.max(0, originalPrice - unitDisc);
    }

    setCart((prevCart) => {
      const existingIndex = prevCart.findIndex(
        (item) =>
          (item.Item || item.name) === (product.Item || product.name) &&
          (item.part || "").toString().trim() === cleanPart &&
          (item.color || "").toString().trim() === cleanColor &&
          (item.selectedSize || "").toString().trim().toUpperCase() === cleanSize
      );

      if (existingIndex !== -1) {
        if (prevCart[existingIndex].qty >= stokTersedia) {
          alert("Stok tidak mencukupi!");
          return prevCart;
        }

        const nextQty = prevCart[existingIndex].qty + 1;
        const currentItemDisc = getItemDiscountAmountPerUnit(prevCart[existingIndex]);

        const newCart = [...prevCart];
        newCart[existingIndex] = {
          ...newCart[existingIndex],
          qty: nextQty,
          discountAmount: currentItemDisc * nextQty,
        };
        return newCart;
      } else {
        if (stokTersedia <= 0) {
          alert("Stok habis!");
          return prevCart;
        }

        return [
          ...prevCart,
          {
            ...product,
            price: originalPrice,
            discountedPrice: finalPricePerUnit,
            promoDiscountType: matchedPromo ? normalizedType : null,
            promoDiscountValue: matchedPromo ? normalizedValue : 0,
            discountType: hasExplicitDiscount ? (discType === "rp" || discType === "nominal" ? "rp" : "percent") : "percent",
            discountValue: hasExplicitDiscount ? (Number(discValue) || 0) : 0,
            discountAmount: hasExplicitDiscount ? unitDisc : 0,
            itemDiscType: hasExplicitDiscount ? (discType === "rp" || discType === "nominal" ? "rp" : "percent") : "percent",
            itemDiscValue: hasExplicitDiscount ? (Number(discValue) || 0) : 0,
            part: cleanPart,
            color: cleanColor,
            selectedSize: cleanSize,
            qty: 1,
          },
        ];
      }
    });
  };

  const sendWhatsApp = () => {
    if (!lastTransaction) return;

    let phone = lastTransaction.customer?.contact || "";
    phone = phone.replace(/\D/g, "");
    if (phone.startsWith("0")) phone = "62" + phone.substring(1);

    const itemsList = Array.isArray(lastTransaction?.items) ? lastTransaction.items : [];

    const computedSubtotal =
      Number(lastTransaction?.subtotal) > 0
        ? Number(lastTransaction.subtotal)
        : itemsList.reduce((acc: number, it: any) => {
            const qty = Math.max(1, Number(it?.qty || 1));
            const unitPrice = Math.max(0, Number(it?.Price ?? it?.price ?? 0) || 0);
            return acc + unitPrice * qty;
          }, 0);

    const computedTotal =
      lastTransaction?.total !== undefined && lastTransaction?.total !== null
        ? Number(lastTransaction.total)
        : Math.max(0, computedSubtotal - Number(lastTransaction?.discount || 0));

    const totalDiscountReceipt = Math.round(computedSubtotal - computedTotal);
    const discountText =
      totalDiscountReceipt < 0
        ? `+Rp ${Math.abs(totalDiscountReceipt).toLocaleString("id-ID")}`
        : `-Rp ${totalDiscountReceipt.toLocaleString("id-ID")}`;

    const itemDetails = itemsList
      .map((it: any) => {
        const itemName = it.Item || it.name || "Produk";
        const size = (it.selectedSize || it.size || "").toUpperCase();
        const qty = Math.max(1, Number(it?.qty || 1));
        const lineSubtotal = (Number(it?.Price ?? it?.price ?? 0) || 0) * qty;
        const discNotes = getItemDiscountNotes(it, itemsList, computedTotal);
        const discLine =
          discNotes.length > 0 ? `\n  _${discNotes.join(" · ")}_` : "";

        return `*${itemName}* (${it.part} - ${it.color} - ${size}) x${qty} = Rp ${lineSubtotal.toLocaleString("id-ID")}${discLine}`;
      })
      .join("\n");

    const message = `*MAHA THE LABEL - OFFICIAL INVOICE*
===============================
*Client:* ${lastTransaction.customer?.name || "Valued Patron"}
*Ref:* #${lastTransaction.id}
*Date:* ${lastTransaction.date} | ${lastTransaction.time}
-----------------------------------------------
${itemDetails}
-----------------------------------------------
*Subtotal:* Rp ${computedSubtotal.toLocaleString("id-ID")}
*Discount:* ${discountText}
*TOTAL AMOUNT: Rp ${computedTotal.toLocaleString("id-ID")}*
-----------------------------------------------
*Payment:* ${lastTransaction.method}
===============================
_Thank you for your patronage. Kind regards._

*IG:* https://www.instagram.com/maha_thelabel`;

    const params = new URLSearchParams({
      phone: phone,
      text: message,
    });

    const waUrl = `https://api.whatsapp.com/send?${params.toString()}`;
    window.open(waUrl, "_blank");
  };

  const sendEmail = () => {
    if (!lastTransaction) return;

    const to = lastTransaction.customer?.email || "";
    const subject = `Receipt from MAHA THE LABEL - ${lastTransaction.id}`;

    const itemsList = Array.isArray(lastTransaction?.items) ? lastTransaction.items : [];

    const computedSubtotal =
      Number(lastTransaction?.subtotal) > 0
        ? Number(lastTransaction.subtotal)
        : itemsList.reduce((acc: number, it: any) => {
            const qty = Math.max(1, Number(it?.qty || 1));
            const unitPrice = Math.max(0, Number(it?.Price ?? it?.price ?? 0) || 0);
            return acc + unitPrice * qty;
          }, 0);

    const computedTotal =
      lastTransaction?.total !== undefined && lastTransaction?.total !== null
        ? Number(lastTransaction.total)
        : Math.max(0, computedSubtotal - Number(lastTransaction?.discount || 0));

    const totalDiscountReceipt = Math.round(computedSubtotal - computedTotal);
    const discountText =
      totalDiscountReceipt < 0
        ? `+Rp ${Math.abs(totalDiscountReceipt).toLocaleString("id-ID")}`
        : `-Rp ${totalDiscountReceipt.toLocaleString("id-ID")}`;

    const itemDetails = itemsList
      .map((it: any) => {
        const itemName = it.Item || it.name || "Produk";
        const part = it.part || "";
        const color = it.color || "";
        const size = (it.selectedSize || it.size || "").toUpperCase();
        const qty = Math.max(1, Number(it?.qty || 1));
        const unitPrice = Number(it?.Price ?? it?.price ?? 0) || 0;
        const discNotes = getItemDiscountNotes(it, itemsList, computedTotal);
        const discLine =
          discNotes.length > 0 ? `\n  (${discNotes.join(" · ")})` : "";

        return `- ${itemName} (${part} - ${color} - ${size}): ${qty} x Rp ${unitPrice.toLocaleString("id-ID")}${discLine}`;
      })
      .join("\n");

    const body = `
Thank you for your purchase!

Transaction ID: ${lastTransaction.id}
Date: ${lastTransaction.date} | Time: ${lastTransaction.time}
---------------------------------------
Items:
${itemDetails}
---------------------------------------
Subtotal: Rp ${computedSubtotal.toLocaleString("id-ID")}
Discount: ${discountText}

Total: Rp ${computedTotal.toLocaleString("id-ID")}
Payment: ${lastTransaction.method}

Best regards,
MAHA THE LABEL
    `.trim();

    window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  
  const handleImportCSV = (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 1. Tentukan cabang terpilih secara otomatis (tanpa perlu kolom outlet di CSV)
    const userRole = currentUser?.role?.toLowerCase();
    let targetOutlet = "";

    if (userRole === 'staff' || userRole === 'admin') {
      targetOutlet = (currentUser?.outlet || selectedOutlet || "").trim();
    } else {
      if (selectedOutlet && selectedOutlet !== 'ALL') {
        targetOutlet = selectedOutlet.trim();
      } else {
        targetOutlet = (currentUser?.outlet || outletsList[0] || "").trim();
      }
    }

    if (!targetOutlet || targetOutlet === 'ALL') {
      alert("Silakan pilih cabang terlebih dahulu sebelum melakukan Import CSV.");
      if (e.target) e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event: any) => {
      try {
        const text = event.target.result;
        const rows = text.split(/\r?\n/);

        if (rows.length <= 1) {
          alert("File CSV kosong atau format tidak sesuai.");
          return;
        }

        // Deteksi pemisah koma (,) atau titik koma (;)
        const delimiter = rows[0].includes(';') ? ';' : ',';
        const headers = rows[0].split(delimiter).map((h: string) => h.trim().toLowerCase());

        const rawParsedData = rows.slice(1).map((row: string) => {
          if (!row.trim()) return null;
          const values = row.split(delimiter);

          const obj: any = {};
          headers.forEach((header: string, i: number) => {
            obj[header] = values[i] ? values[i].trim() : "";
          });

          const item = obj.item || obj.name || obj.nama || "";
          if (!item) return null;

          const part = obj.part || "";
          const color = obj.color || obj.warna || "";
          const size = obj.size || obj.ukuran || "";
          const rawSku = (obj.sku || "").trim();

          const generatedSku =
            rawSku ||
            `sku-${item}-${part}-${color}-${size}`
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '-');

          return {
            sku: generatedSku,
            hasExplicitSku: Boolean(rawSku),
            Item: item,
            Part: part,
            Color: color,
            Size: size,
            Category: obj.category || obj.kategori || "General",
            Price: parseInt(obj.price || obj.harga || "0", 10) || 0,
            Total: parseInt(obj.total || obj.stock || obj.stok || "0", 10) || 0,
            // Otomatis pakai cabang yang sedang terpilih di aplikasi
            outlet_name: targetOutlet
          };
        }).filter(Boolean) as any[];

        if (rawParsedData.length === 0) {
          alert("Tidak ada data produk yang valid terbaca dari CSV.");
          return;
        }

        // 2. Gabungkan jika di dalam 1 file CSV ada SKU yang sama berulang
        const groupedMap = new Map<string, any>();
        for (const rowItem of rawParsedData) {
          const uniqueKey = rowItem.sku.toLowerCase();
          if (groupedMap.has(uniqueKey)) {
            const existingRow = groupedMap.get(uniqueKey);
            existingRow.Total += rowItem.Total;
            if (rowItem.Price > 0) existingRow.Price = rowItem.Price;
          } else {
            groupedMap.set(uniqueKey, { ...rowItem });
          }
        }
        const parsedData = Array.from(groupedMap.values());

        // 3. Ambil data produk dari database
        const { data: existingProducts, error: fetchBeforeErr } = await supabase
          .from('products')
          .select('*');

        if (fetchBeforeErr) throw fetchBeforeErr;

        let updatedCount = 0;
        let insertedCount = 0;

        for (const newItem of parsedData) {
          // Cari produk yang SKU-nya sama DI CABANG TERPILIH (targetOutlet)
          const found = existingProducts?.find((p) => {
            const dbOutlet = (p.outlet_name || "").trim().toLowerCase();
            if (dbOutlet !== targetOutlet.toLowerCase()) return false;

            const dbSku = (p.sku || "").trim().toLowerCase();
            const csvSku = newItem.sku.toLowerCase();

            if (dbSku && csvSku && dbSku === csvSku) return true;

            if (!newItem.hasExplicitSku) {
              return (
                (p.Item || "").trim().toLowerCase() === newItem.Item.toLowerCase() &&
                (p.Part || "").trim().toLowerCase() === newItem.Part.toLowerCase() &&
                (p.Color || "").trim().toLowerCase() === newItem.Color.toLowerCase() &&
                (p.Size || "").trim().toLowerCase() === newItem.Size.toLowerCase()
              );
            }

            return false;
          });

          const { hasExplicitSku, ...payload } = newItem;

          if (found) {
            // SKU sudah ada di cabang terpilih -> tambahkan stoknya
            const mergedStock = (parseInt(found.Total || "0", 10) || 0) + payload.Total;
            const { error: updateErr } = await supabase
              .from('products')
              .update({
                Total: mergedStock,
                Price: payload.Price > 0 ? payload.Price : found.Price,
                Item: payload.Item,
                Part: payload.Part,
                Color: payload.Color,
                Size: payload.Size,
                Category: payload.Category
              })
              .eq('id', found.id);

            if (updateErr) throw new Error(`Gagal update ${payload.sku}: ${updateErr.message}`);
            updatedCount++;
          } else {
            // SKU belum ada di cabang terpilih -> buat baru di cabang terpilih
            const { error: insertErr } = await supabase
              .from('products')
              .insert([payload]);

            if (insertErr) throw new Error(`Gagal tambah baru ${payload.sku}: ${insertErr.message}`);
            insertedCount++;
          }
        }

        const { data: latestData, error: fetchErr } = await supabase.from('products').select('*');
        if (!fetchErr && latestData) {
          setProducts(latestData);
        }

        alert(
          `Import ke cabang "${targetOutlet}" berhasil!\n` +
          `• Stok ditambah: ${updatedCount} item\n` +
          `• Item baru masuk: ${insertedCount} item`
        );
      } catch (err: any) {
        console.error("Import Error:", err);
        alert("Gagal Import CSV:\n" + err.message);
      } finally {
        if (e.target) e.target.value = "";
      }
    };

    reader.readAsText(file);
  };


  // Fungsi untuk menghasilkan format m/d/yyyy yang seragam di semua perangkat
  const getFormattedDate = (dateObj = new Date()) => {
    const month = dateObj.getMonth() + 1; // getMonth() dimulai dari 0
    const day = dateObj.getDate();
    const year = dateObj.getFullYear();
    
    return `${month}/${day}/${year}`; // Hasil selalu: m/d/yyyy (contoh: 10/2/2026)
  };

  const handlePayment = async () => {
    const userRole = (currentUser?.role || "").toString().toLowerCase().trim();
    
    // 1. Ambil nama outlet dari currentUser dengan mengecek semua kemungkinan nama field/kolom
    const userOutlet = currentUser?.outlet || currentUser?.outlet_name || currentUser?.branch || currentUser?.cabang;

    // 2. Tentukan activeOutlet secara presisi
    let activeOutlet = "";

    if (userRole === 'staff' || userRole === 'admin') {
      activeOutlet = userOutlet;
    } else {
      if (selectedOutlet && selectedOutlet !== 'ALL') {
        activeOutlet = selectedOutlet;
      } else {
        activeOutlet = userOutlet;
      }
    }

    if (!activeOutlet || activeOutlet === 'ALL') {
      activeOutlet = "Maha Lembongan";
    }

    const normalizedActiveOutlet = activeOutlet.trim().toLowerCase();

    // Helper pencari produk khusus di CABANG AKTIF (activeOutlet)
    const findProductInActiveOutlet = (sourceList: any[], item: any) => {
      const targetItem = (item.Item || item.name || "").trim().toLowerCase();
      const targetPart = (item.Part || item.part || "").trim().toLowerCase();
      const targetColor = (item.Color || item.color || "").trim().toLowerCase();
      const targetSize = (item.selectedSize || item.Size || item.size || "").trim().toUpperCase();
      const targetSku = (item.sku || item.SKU || item.kode_sku || "").trim().toLowerCase();

      return sourceList.find((p: any) => {
        // WAJIB cocok dengan cabang yang sedang transaksi!
        const dbOutlet = (p.outlet_name || "").trim().toLowerCase();
        if (dbOutlet !== normalizedActiveOutlet) return false;

        // Prioritas 1: Jika item di cart punya ID database dan cabangnya cocok
        if (item.id && p.id === item.id) return true;

        // Prioritas 2: Cocokkan detail produk + size di cabang aktif
        const sameDetail =
          (p.Item || "").trim().toLowerCase() === targetItem &&
          (p.Part || "").trim().toLowerCase() === targetPart &&
          (p.Color || "").trim().toLowerCase() === targetColor &&
          (p.Size || "").trim().toUpperCase() === targetSize;

        if (sameDetail) return true;

        // Prioritas 3: Cocokkan SKU di cabang aktif
        if (targetSku && (p.sku || "").trim().toLowerCase() === targetSku) return true;

        return false;
      });
    };

    const itemsWithSku = cart.map((item: any) => {
      const matchedProduct = findProductInActiveOutlet(products, item);

      const resolvedSku = String(
        item?.sku ||
          item?.SKU ||
          item?.kode_sku ||
          matchedProduct?.sku ||
          matchedProduct?.SKU ||
          matchedProduct?.kode_sku ||
          ""
      ).trim();

      return {
        ...item,
        sku: resolvedSku,
      };
    });

    const newTransaction = {
      id: `${Date.now()}`,
      date: getFormattedDate(),
      time: new Date().toLocaleTimeString(),
      staff: currentUser?.name || '-',
      shift: (new Date().getHours() * 60 + new Date().getMinutes()) <= 915 ? "Morning" : "Evening",
      customer: { ...customer },
      items: itemsWithSku,
      subtotal: subtotalGross,
      discount: grandTotalDiscount,
      total: totalFinal,
      method: paymentMethod,
      outlet_name: activeOutlet,
    };

    const { error: saleErr } = await supabase.from('sales').insert([newTransaction]);
    if (saleErr) {
      alert("Gagal menyimpan transaksi: " + saleErr.message);
      return;
    }

    // Array untuk menampung perubahan stok secara lokal
    let updatedProductsList = [...products];

    for (const item of cart) {
      // Cari dari updatedProductsList agar jika ada item yang sama dalam 1 keranjang, stok terpotong berurutan
      const matchedProduct = findProductInActiveOutlet(updatedProductsList, item);

      if (matchedProduct) {
        const currentStock = parseInt(matchedProduct.Total || 0, 10) || 0;
        const updatedStock = Math.max(0, currentStock - (Number(item.qty) || 1));

        // Update ke database Supabase (aman karena id milik baris cabang aktif)
        const { error: stockErr } = await supabase
          .from('products')
          .update({ Total: updatedStock })
          .eq('id', matchedProduct.id);

        if (stockErr) {
          console.error(`Gagal potong stok ${matchedProduct.sku}:`, stockErr.message);
        }

        // Update juga nilai di dalam array lokal
        updatedProductsList = updatedProductsList.map(p => 
          p.id === matchedProduct.id ? { ...p, Total: updatedStock } : p
        );
      }
    }

    // 3. UPDATE STATE PRODUK SEKETIKA TANPA REFRESH HALAMAN!
    setProducts(updatedProductsList);

    setLastTransaction(newTransaction);
    setSalesHistory((prev) => [newTransaction, ...prev]);

    setShowReceipt(true);
    setCart([]);
    setDiscountValue(0);
    setCustomer({ name: '', contact: '', email: '' });
    setDiscountType('percent');
    setPaymentMethod('Cashless');
  };
  
  const targetManualOutlet = useMemo(() => {
    if (selectedOutlet && selectedOutlet !== "ALL") {
      return selectedOutlet;
    }
    return manualOutlet || "";
  }, [selectedOutlet, manualOutlet]);

  const filteredStockProducts = useMemo(() => {
    const q = manualStockSearch.trim().toLowerCase();
    const cleanOutlet = targetManualOutlet.trim().toLowerCase();
    if (!q || !cleanOutlet) return [];

    return (products || [])
      .filter((p) => {
        const outletMatch =
          (p.outlet_name || "").toString().trim().toLowerCase() === cleanOutlet;
        if (!outletMatch) return false;

        const item = String(p.Item || p.name || "").toLowerCase();
        const part = String(p.Part || p.part || "").toLowerCase();
        const color = String(p.Color || p.color || "").toLowerCase();
        const size = String(p.Size || p.size || "").toLowerCase();
        const sku = String(p.sku || p.SKU || "").toLowerCase();
        const combined = `${item} ${part} ${color} ${size} ${sku}`;

        // Mendukung pencarian multi-kata (misal ketik "bikini top red")
        return q.split(/\s+/).every((word) => combined.includes(word));
      })
      .slice(0, 15);
  }, [manualStockSearch, products, targetManualOutlet]);

  const matchedManualProduct = useMemo(() => {
    const cleanSku = manualSku.trim().toLowerCase();
    const cleanOutlet = targetManualOutlet.trim().toLowerCase();
    if (!cleanSku || !cleanOutlet) return null;

    return (
      products.find(
        (p) =>
          (p.sku || "").toString().trim().toLowerCase() === cleanSku &&
          (p.outlet_name || "").toString().trim().toLowerCase() === cleanOutlet
      ) || null
    );
  }, [manualSku, products, targetManualOutlet]);

  const handleAddManual = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const cleanSku = manualSku.trim();
    const qtyToAdd = parseInt(manualStock, 10) || 0;

    if (!targetManualOutlet) {
      alert("Silakan pilih cabang tertentu terlebih dahulu!");
      return;
    }

    if (!cleanSku) {
      alert("SKU wajib diisi!");
      return;
    }

    if (qtyToAdd <= 0) {
      alert("Jumlah stok wajib diisi minimal 1!");
      return;
    }

    if (inventoryMode === "stock") {
      if (!matchedManualProduct) {
        alert(
          `SKU "${cleanSku}" tidak ditemukan di cabang ${targetManualOutlet}. Silakan pilih mode "Tambah Produk" untuk mendaftarkan produk baru.`
        );
        return;
      }

      const currentStock = parseInt(matchedManualProduct.Total || 0, 10);
      const updatedStock = currentStock + qtyToAdd;

      const { error } = await supabase
        .from("products")
        .update({ Total: updatedStock })
        .eq("id", matchedManualProduct.id);

      if (error) {
        alert("Gagal menambah stok: " + error.message);
        return;
      }

      setProducts((prev) =>
        prev.map((p) =>
          p.id === matchedManualProduct.id ? { ...p, Total: updatedStock } : p
        )
      );

      alert(`Stok ${cleanSku} di ${targetManualOutlet} berhasil ditambah! Total stok sekarang: ${updatedStock} pcs`);
      setManualSku("");
      setManualStock("");
      return;
    }

    // Mode: Tambah Produk Baru -> Wajib isi semua isian termasuk SKU
    const newItemName = manualName.trim();
    const newItemPart = manualPart.trim();
    const newItemColor = manualColor.trim();
    const newItemSize = manualSize.trim().toUpperCase();
    const priceNum = parseInt(manualPrice, 10);

    if (
      !cleanSku ||
      !newItemName ||
      !manualCategory.trim() ||
      !newItemPart ||
      !newItemColor ||
      !newItemSize ||
      isNaN(priceNum) ||
      priceNum <= 0 ||
      qtyToAdd <= 0
    ) {
      alert("Semua kolom wajib diisi lengkap (terutama SKU, rincian produk, harga, dan stok awal)!");
      return;
    }

    if (matchedManualProduct) {
      alert(
        `SKU "${cleanSku}" sudah terdaftar di cabang ${targetManualOutlet}! Silakan pindah ke mode "Tambah Stok" untuk menambah stoknya.`
      );
      return;
    }

    const newRow = {
      Item: newItemName,
      Part: newItemPart,
      Color: newItemColor,
      Size: newItemSize,
      Price: priceNum,
      Total: qtyToAdd,
      Category: manualCategory,
      sku: cleanSku,
      outlet_name: targetManualOutlet,
    };

    const { data, error } = await supabase
      .from("products")
      .insert([newRow])
      .select();

    if (error) {
      alert("Gagal menambahkan produk baru: " + error.message);
      return;
    }

    if (data && data.length > 0) {
      setProducts((prev) => [...prev, data[0]]);
    } else {
      fetchProductsFromSupabase();
    }

    alert(`Produk baru (${cleanSku}) berhasil ditambahkan ke ${targetManualOutlet}!`);
    setManualSku("");
    setManualName("");
    setManualCategory(CATEGORIES[0]);
    setManualPart("");
    setManualColor("");
    setManualSize("");
    setManualPrice("");
    setManualStock("");
  };

  const resetSystem = () => {
    if(confirm("PERINGATAN: Ini akan menghapus SELURUH data stok, staff, dan penjualan. Lanjutkan?")) {
      localStorage.clear();
      window.location.reload();
    }
  };
  
  const exportToExcel = (type = 'sales', dataToPrint: any[] | null = null) => {
    // 1. DETERMINE CURRENT OUTLET NAME & CHECK IF ALL BRANCHES IS SELECTED
    const userRole = (currentUser?.role || "").toString().toLowerCase().trim();
    const userOutlet = currentUser?.outlet || currentUser?.outlet_name || currentUser?.cabang || "";
    const currentSelected = (selectedOutlet || "").toString().trim().toUpperCase();

    let isAllBranches = false;
    let activeOutletName = "MAHA_ALL_BRANCHES";

    if (userRole === 'staff' || userRole === 'admin') {
      const staffBranch = userOutlet || "Maha Lembongan";
      activeOutletName = staffBranch.toLowerCase().startsWith('maha')
        ? staffBranch
        : `Maha ${staffBranch}`;
      isAllBranches = false;
    } else {
      if (!currentSelected || currentSelected === 'ALL' || currentSelected === 'ALL BRANCHES' || currentSelected === 'SEMUA') {
        isAllBranches = true;
        activeOutletName = "MAHA_ALL_BRANCHES";
      } else {
        isAllBranches = false;
        activeOutletName = selectedOutlet.toLowerCase().startsWith('maha')
          ? selectedOutlet
          : `Maha ${selectedOutlet}`;
      }
    }

    const sanitizedOutletName = activeOutletName.replace(/[^a-zA-Z0-9_-]/g, '_');

    // 2. AMBIL DATA DENGAN FILTER YANG SESUAI JIKA DATATOPRINT KOSONG / PADA SAAT TYPE INVENTORY
    let sourceData = dataToPrint;

    if (type === 'sales') {
      if (!sourceData || sourceData.length === 0) {
        sourceData = typeof getFilteredSales === 'function' ? getFilteredSales() : [];
      }
    } else {
      // TIPE INVENTORY
      let rawInventory = (sourceData && sourceData.length > 0)
        ? sourceData
        : (typeof products !== 'undefined' ? products : []);

      // JIKA BUKAN ALL BRANCHES, FILTER BARANG SESUAI OUTLET / CABANG YANG DIPILIH
      if (!isAllBranches) {
        const targetBranch = (selectedOutlet || userOutlet || "").toString().toLowerCase().trim();
        rawInventory = rawInventory.filter((p: any) => {
          const itemOutlet = (p.outlet || p.outlet_name || p.cabang || p.Outlet || p.store || "").toString().toLowerCase().trim();
          return !itemOutlet || itemOutlet.includes(targetBranch.replace('maha ', '')) || targetBranch.includes(itemOutlet);
        });
      }

      sourceData = rawInventory;
    }

    if (!sourceData || sourceData.length === 0) {
      alert("Tidak ada data untuk di-export sesuai filter yang dipilih.");
      return;
    }

    let dataToExport: any[] = [];

    if (type === 'sales') {
      dataToExport = sourceData.flatMap((sale) => {
        let rawItems = sale.items;
        if (typeof rawItems === 'string') {
          try { rawItems = JSON.parse(rawItems); } catch (e) { rawItems = []; }
        }
        const safeItems = Array.isArray(rawItems) ? rawItems : [];

        const itemBaseList = safeItems.map((item: any) => {
          const itemQty = Math.max(1, Number(item.qty || 1));
          const unitPrice = Math.max(0, Number(item.Price ?? item.price ?? 0) || 0);
          const grossTotal = unitPrice * itemQty;

          const rawDiscountedPrice =
            item.discountedPrice !== undefined &&
            item.discountedPrice !== null &&
            !Number.isNaN(Number(item.discountedPrice))
              ? Number(item.discountedPrice)
              : null;

          const hasSalePrice =
            rawDiscountedPrice !== null && rawDiscountedPrice !== unitPrice;
          const saleUnitPrice = hasSalePrice
            ? Math.max(0, rawDiscountedPrice!)
            : unitPrice;
          const saleDiscTotal = (unitPrice - saleUnitPrice) * itemQty;
          const afterSaleTotal = saleUnitPrice * itemQty;

          const itemDiscType =
            item.itemDiscType === "rp" ||
            item.itemDiscType === "nominal" ||
            item.discountType === "rp" ||
            item.discountType === "nominal"
              ? "rp"
              : "percent";

          const hasNonZeroItemDisc =
            item.itemDiscValue !== undefined &&
            item.itemDiscValue !== null &&
            !Number.isNaN(Number(parseFloat(String(item.itemDiscValue)))) &&
            Number(parseFloat(String(item.itemDiscValue))) !== 0;

          const rawItemDiscVal = hasNonZeroItemDisc
            ? item.itemDiscValue
            : (item.discountValue ?? 0);

          const parsedItemDiscVal = Number(parseFloat(String(rawItemDiscVal)));
          const itemDiscVal = Number.isNaN(parsedItemDiscVal) ? 0 : parsedItemDiscVal;

          let itemExtraDiscTotal = 0;
          if (itemDiscVal !== 0) {
            if (itemDiscType === "rp") {
              itemExtraDiscTotal = Math.round(itemDiscVal * itemQty);
            } else {
              const clampedPct = Math.min(100, itemDiscVal);
              itemExtraDiscTotal = Math.round((afterSaleTotal * clampedPct) / 100);
            }
          }

          const afterItemDiscTotal = afterSaleTotal - itemExtraDiscTotal;

          return {
            item,
            itemQty,
            unitPrice,
            grossTotal,
            saleDiscTotal,
            itemExtraDiscTotal,
            afterItemDiscTotal,
          };
        });

        const sumAfterItemDisc = itemBaseList.reduce(
          (acc, x) => acc + x.afterItemDiscTotal,
          0
        );
        const saleTotalActual = Number(sale.total_amount ?? sale.total ?? 0);
        const inferredGlobalNominal =
          sumAfterItemDisc > 0 && saleTotalActual > 0 && Math.abs(sumAfterItemDisc - saleTotalActual) > 1
            ? sumAfterItemDisc - saleTotalActual
            : 0;

        const globalPctShared =
          inferredGlobalNominal !== 0 && sumAfterItemDisc > 0
            ? (inferredGlobalNominal / sumAfterItemDisc) * 100
            : 0;

        const saleDateFormatted = sale.date
          ? new Date(sale.date).toLocaleDateString('id-ID')
          : (sale.created_at ? new Date(sale.created_at).toLocaleDateString('id-ID') : '-');

        const saleOutletName = sale.outlet || sale.outlet_name || sale.cabang || sale.Outlet || sale.store || "Maha Lembongan";

        return itemBaseList.map(({ item, itemQty, unitPrice, grossTotal, saleDiscTotal, itemExtraDiscTotal, afterItemDiscTotal }) => {
          const transactionId = String(sale.id ?? sale.invoice ?? "-").trim() || "-";
          const globalDiscForItem =
            globalPctShared !== 0
              ? Math.round((afterItemDiscTotal * globalPctShared) / 100)
              : 0;

          const totalDiscNominal = Math.round(
            saleDiscTotal + itemExtraDiscTotal + globalDiscForItem
          );
          const totalItemFinal = Math.round(grossTotal - totalDiscNominal);

          let discPercentDisplay = '-';
          if (grossTotal > 0 && totalDiscNominal !== 0) {
            const pct = (totalDiscNominal / grossTotal) * 100;
            const roundedTwo = Number(pct.toFixed(2));
            discPercentDisplay = Number.isInteger(roundedTwo)
              ? `${Math.round(roundedTwo)}%`
              : `${roundedTwo}%`;
          }

          const row: Record<string, any> = {};

          if (isAllBranches) {
            row["Outlet"] = saleOutletName;
          }

          row["Tanggal"] = saleDateFormatted + ' ' + (sale.time || '');
          row["ID Transaksi"] = transactionId;
          row["Qty"] = itemQty;
          row["SKU"] = item.sku || item.SKU || "-";
          row["Item"] = `${item.Item || item.name || '-'} ${item.part || '-'} ${item.color || '-'} (${item.selectedSize || item.size || '-'})`;
          row["Unit Price"] = unitPrice;
          row["Total Item"] = grossTotal;
          row["Disc %"] = discPercentDisplay;
          row["Disc Nominal"] = totalDiscNominal;
          row["Final Price"] = totalItemFinal;
          row["Pay Method"] = sale.payment_method || sale.method || 'Cash';
          row["Shift"] = sale.shift || '-';
          row["PIC"] = sale.staff || '-';

          return row;
        });
      });
    } else {
      // TIPE INVENTORY / STOCK
      dataToExport = sourceData.map((p) => {
        const row: Record<string, any> = {};

        if (isAllBranches) {
          row["Outlet"] = p.outlet || p.outlet_name || p.cabang || p.Outlet || p.store || "Maha Lembongan";
        }

        row['SKU'] = p.sku || p.SKU || '-';
        row['Item'] = p.item || p.Item || p.name || '-';
        row['Part'] = p.part || p.Part || '-';
        row['Color'] = p.color || p.Color || '-';
        row['Size'] = p.size || p.Size || '-';
        row['Category'] = p.category || p.Category || '-';
        row['Stok'] = parseInt(p.Total || p.stock || p.stok || p.qty || 0);
        row['Harga'] = Number(p.price || p.Price || p.harga || 0);

        return row;
      });
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);

    // Cari index kolom "ID Transaksi" dan paksa tipe selnya menjadi string ('s')
    const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    let idColIndex = -1;

    for (let c = range.s.c; c <= range.e.c; c++) {
      const headerCell = ws[XLSX.utils.encode_cell({ r: range.s.r, c })];
      if (headerCell && String(headerCell.v) === "ID Transaksi") {
        idColIndex = c;
        break;
      }
    }

    if (idColIndex !== -1) {
      for (let r = range.s.r + 1; r <= range.e.r; r++) {
        const cellRef = XLSX.utils.encode_cell({ r, c: idColIndex });
        const cell = ws[cellRef];
        if (cell) {
          cell.v = String(cell.v ?? "");
          cell.t = "s";
          delete cell.w;
        }
      }
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const fileName = `Laporan_${sanitizedOutletName}_${type}_${todayStr}.xlsx`;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, ws, "Laporan");
    XLSX.writeFile(workbook, fileName);
  };

  const exportToPDF = async (dataToPrint: any[] | null = null) => {
    const userRole = (currentUser?.role || "").toString().toLowerCase().trim();
    const userOutlet = currentUser?.outlet || currentUser?.outlet_name || currentUser?.cabang;

    // 1. DENTIFIKASI JUDUL CABANG SECARA PRESISI
    let displayOutletHeader = "MAHA THE LABEL (ALL BRANCHES)";

    if (userRole === 'staff' || userRole === 'admin') {
      // Staff / Admin: Selalu cabang tempat mereka ditugaskan
      const staffBranch = userOutlet || "Maha Lembongan";
      displayOutletHeader = staffBranch.toLowerCase().startsWith('maha')
        ? staffBranch
        : `Maha ${staffBranch}`;
    } else {
      // Manager / Super Admin
      if (selectedOutlet && selectedOutlet !== 'ALL') {
        displayOutletHeader = selectedOutlet.toLowerCase().startsWith('maha')
          ? selectedOutlet
          : `Maha ${selectedOutlet}`;
      } else {
        // Jika pilih ALL atau belum memilih
        displayOutletHeader = "MAHA THE LABEL (ALL BRANCHES)";
      }
    }

    // 2. AMBIL DATA DENGAN FILTER YANG SESUAI (JIKA DATATOPRINT KOSONG)
    let sourceData = dataToPrint;
    if (!sourceData || sourceData.length === 0) {
      // Gunakan data terfilter dari fungsi getFilteredSales()
      sourceData = getFilteredSales();
    }

    const safeSales = sourceData.map(sale => {
      let rawItems = sale.items;
      if (typeof rawItems === 'string') {
        try { rawItems = JSON.parse(rawItems); } catch(e) { rawItems = []; }
      }
      return {
        ...sale,
        total: Number(sale.total_amount || sale.total || 0),
        discount: Number(sale.discount || 0),
        method: sale.payment_method || sale.method || 'Cash',
        items: Array.isArray(rawItems) ? rawItems : [],
        date: sale.date ? new Date(sale.date).toLocaleDateString('id-ID') : (sale.created_at ? new Date(sale.created_at).toLocaleDateString('id-ID') : '-'),
        time: sale.time || (sale.date ? new Date(sale.date).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '')
      };
    });

    const allRows = safeSales.flatMap(sale => {
      const itemBaseList = sale.items.map((item: any) => {
        const itemQty = Math.max(1, Number(item.qty || 1));
        const unitPrice = Math.max(0, Number(item.Price ?? item.price ?? 0) || 0);
        const grossTotal = unitPrice * itemQty;

        // 1. Potongan Program Sale (dari harga awal ke harga sale)
        const rawDiscountedPrice =
          item.discountedPrice !== undefined &&
          item.discountedPrice !== null &&
          !Number.isNaN(Number(item.discountedPrice))
            ? Number(item.discountedPrice)
            : null;

        const hasSalePrice =
          rawDiscountedPrice !== null && rawDiscountedPrice !== unitPrice;
        const saleUnitPrice = hasSalePrice
          ? Math.max(0, rawDiscountedPrice!)
          : unitPrice;
        const saleDiscTotal = (unitPrice - saleUnitPrice) * itemQty;
        const afterSaleTotal = saleUnitPrice * itemQty;

        // 2. Potongan Diskon Tambahan Per Item (murni per item, tidak dibagi ke item lain)
        const itemDiscType =
          item.itemDiscType === "rp" ||
          item.itemDiscType === "nominal" ||
          item.discountType === "rp" ||
          item.discountType === "nominal"
            ? "rp"
            : "percent";

        const hasNonZeroItemDisc =
          item.itemDiscValue !== undefined &&
          item.itemDiscValue !== null &&
          !Number.isNaN(Number(parseFloat(String(item.itemDiscValue)))) &&
          Number(parseFloat(String(item.itemDiscValue))) !== 0;

        const rawItemDiscVal = hasNonZeroItemDisc
          ? item.itemDiscValue
          : (item.discountValue ?? 0);

        const parsedItemDiscVal = Number(parseFloat(String(rawItemDiscVal)));
        const itemDiscVal = Number.isNaN(parsedItemDiscVal) ? 0 : parsedItemDiscVal;

        let itemExtraDiscTotal = 0;
        if (itemDiscVal !== 0) {
          if (itemDiscType === "rp") {
            itemExtraDiscTotal = Math.round(itemDiscVal * itemQty);
          } else {
            const clampedPct = Math.min(100, itemDiscVal);
            itemExtraDiscTotal = Math.round((afterSaleTotal * clampedPct) / 100);
          }
        }

        const afterItemDiscTotal = afterSaleTotal - itemExtraDiscTotal;

        return {
          item,
          itemQty,
          grossTotal,
          saleDiscTotal,
          itemExtraDiscTotal,
          afterItemDiscTotal,
        };
      });

      // 3. Potongan Diskon Global (dihitung dari selisih subtotal setelah diskon item terhadap total akhir transaksi)
      const sumAfterItemDisc = itemBaseList.reduce(
        (acc: number, x: { afterItemDiscTotal: number }) =>
          acc + x.afterItemDiscTotal,
        0
      );

      const saleTotalActual = Number(sale.total_amount ?? sale.total ?? 0);
      const inferredGlobalNominal =
        sumAfterItemDisc > 0 && saleTotalActual > 0 && Math.abs(sumAfterItemDisc - saleTotalActual) > 1
          ? sumAfterItemDisc - saleTotalActual
          : 0;

      const globalPctShared =
        inferredGlobalNominal !== 0 && sumAfterItemDisc > 0
          ? (inferredGlobalNominal / sumAfterItemDisc) * 100
          : 0;

      return itemBaseList.map(row => {
        const globalDiscForItem =
          globalPctShared !== 0
            ? Math.round((row.afterItemDiscTotal * globalPctShared) / 100)
            : 0;

        const totalDiscNominal = Math.round(
          row.saleDiscTotal + row.itemExtraDiscTotal + globalDiscForItem
        );
        const totalItemFinal = Math.round(row.grossTotal - totalDiscNominal);

        let discPercentDisplay = "-";
        if (row.grossTotal > 0 && totalDiscNominal !== 0) {
          const pct = (totalDiscNominal / row.grossTotal) * 100;
          const roundedTwo = Number(pct.toFixed(2));
          discPercentDisplay = Number.isInteger(roundedTwo)
            ? `${Math.round(roundedTwo)}%`
            : `${roundedTwo}%`;
        }

        const skuCode = (row.item.sku || row.item.SKU || "-").toString().trim() || "-";

        return {
          date: sale.date,
          time: sale.time,
          qty: row.itemQty,
          sku: skuCode,
          fullItemName: `${row.item.Item || row.item.name || "-"} ${row.item.part || "-"} ${row.item.color || "-"} (${row.item.selectedSize || row.item.size || "-"})`,
          discPersen: discPercentDisplay,
          discNominal: totalDiscNominal,
          finalPrice: totalItemFinal,
          method: sale.method,
        };
      });
    });

    const totalQty = allRows.reduce((acc, row) => acc + row.qty, 0);
    const totalDiscountNominal = allRows.reduce((acc, row) => acc + row.discNominal, 0);
    const grandTotal = allRows.reduce((acc, row) => acc + row.finalPrice, 0);

    const cashTotal = allRows
      .filter(row => row.method?.toLowerCase() === 'cash')
      .reduce((acc, row) => acc + row.finalPrice, 0);

    const cashlessTotal = allRows
      .filter(row => row.method?.toLowerCase() !== 'cash')
      .reduce((acc, row) => acc + row.finalPrice, 0);

    const tableRowsHtml = allRows.map(row => `
      <tr>
        <td>${row.date}<br/><small>${row.time}</small></td>
        <td style="text-align:center">${row.qty}</td>
        <td style="font-family:monospace;font-size:9px">${row.sku}</td>
        <td>${row.fullItemName}</td>
        <td style="text-align:center">${row.discPersen}</td>
        <td style="text-align:right">Rp ${row.discNominal.toLocaleString('id-ID')}</td>
        <td style="text-align:right">Rp ${row.finalPrice.toLocaleString('id-ID')}</td>
        <td style="text-align:center">${row.method}</td>
      </tr>
    `).join('');
    
    let periodText = "";

    if (dateRange === 'daily' || dateRange === 'today') {
      const todayFormatted = formatDateWithOrdinal(new Date());
      periodText = `${todayFormatted} - ${todayFormatted}`;
    } else if (dateRange === 'custom' && customStart && customEnd) {
      const startFormatted = formatDateWithOrdinal(customStart);
      const endFormatted = formatDateWithOrdinal(customEnd);
      periodText = `${startFormatted} - ${endFormatted}`;
    } else if (safeSales && safeSales.length > 0) {
      const dates = safeSales.map(s => s.created_at || s.date_raw || s.date).filter(Boolean);
      if (dates.length > 0) {
        const firstDate = dates[dates.length - 1];
        const lastDate = dates[0];
        periodText = `${formatDateWithOrdinal(firstDate)} - ${formatDateWithOrdinal(lastDate)}`;
      }
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
      <html>
        <head>
          <title>Laporan Penjualan - ${displayOutletHeader}</title>
          <style>
            body { font-family: 'Segoe UI', sans-serif; padding: 20px; color: #1e293b; }
            .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 20px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
            th, td { border: 1px solid #e2e8f0; padding: 8px; font-size: 10px; }
            th { background-color: #f8fafc; text-transform: uppercase; color: #64748b; }
            .footer-row { background-color: #f1f5f9; font-weight: bold; }
            .summary-box { margin-top: 30px; display: flex; gap: 20px; }
            .summary-card { border: 1px solid #e2e8f0; padding: 15px; border-radius: 10px; flex: 1; }
            .summary-card h4 { margin: 0 0 10px 0; font-size: 12px; color: #64748b; }
            .summary-card p { margin: 0; font-size: 16px; font-weight: bold; color: #0f172a; }
            
            @media print { 
              .no-print { display: none; }
              @page {
                margin: 15mm 10mm 15mm 10mm;
                @bottom-left {
                  content: "Printed: " "${new Date().toLocaleString('id-ID')}";
                  font-size: 9px;
                  font-family: 'Segoe UI', sans-serif;
                  color: #64748b;
                }
                @bottom-right {
                  content: "Halaman " counter(page) " dari " counter(pages);
                  font-size: 9px;
                  font-family: 'Segoe UI', sans-serif;
                  color: #64748b;
                }
              }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 style="margin:0; font-size: 18px;">${displayOutletHeader.toUpperCase()} - SALES REPORT</h1>
            <p style="margin:5px 0; font-size:10px; font-weight: bold; color: #475569;">
              Periode: ${periodText}
            </p>
          </div>

          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Qty</th>
                <th>SKU</th>
                <th style="width:25%">Item Part Color (Size)</th>
                <th>Disc %</th>
                <th>Disc Nominal</th>
                <th>Final Price</th>
                <th>Method</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
            <tfoot>
              <tr class="footer-row">
                <td style="text-align:right">TOTAL</td>
                <td style="text-align:center">${totalQty}</td>
                <td colspan="3"></td>
                <td style="text-align:right">Rp ${totalDiscountNominal.toLocaleString('id-ID')}</td>
                <td style="text-align:right">Rp ${grandTotal.toLocaleString('id-ID')}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>

          <div class="summary-box">
            <div class="summary-card">
              <h4>Total Cash</h4>
              <p>Rp ${cashTotal.toLocaleString('id-ID')}</p>
            </div>
            <div class="summary-card">
              <h4>Total Cashless (Card/QRIS)</h4>
              <p>Rp ${cashlessTotal.toLocaleString('id-ID')}</p>
            </div>
            <div class="summary-card" style="background-color: #eff6ff; border-color: #bfdbfe;">
              <h4>Grand Total Revenue</h4>
              <p style="color: #2563eb;">Rp ${grandTotal.toLocaleString('id-ID')}</p>
            </div>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // Form state program sale
  const [promoName, setPromoName] = useState("");
  const [promoStartDate, setPromoStartDate] = useState("");
  const [promoEndDate, setPromoEndDate] = useState("");
  const [promoDiscType, setPromoDiscType] = useState<PromoDiscountType>("percent");
  const [promoDiscValue, setPromoDiscValue] = useState("20");
  const [promoTargetType, setPromoTargetType] = useState<SaleTargetType>("category");
  const [selectedPromoSkus, setSelectedPromoSkus] = useState<string[]>([]);
  const [selectedPromoItems, setSelectedPromoItems] = useState<string[]>([]);
  const [selectedPromoCategories, setSelectedPromoCategories] = useState<string[]>([]);
  const [promoOutlets, setPromoOutlets] = useState<string[]>(["ALL"]);
  const [promoTargetSearch, setPromoTargetSearch] = useState("");

  const fetchSalePromotions = async () => {
    setLoadingPromotions(true);
    try {
      const { data, error } = await supabase
        .from("sale_promotions")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setSalePromotions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Gagal memuat program sale:", err);
    } finally {
      setLoadingPromotions(false);
    }
  };

  const renderPromoTargetSearchInput = (placeholder: string) => {
    const query = promoTargetSearch.trim().toLowerCase();
    return (
      <div className="relative mb-2">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          type="text"
          value={promoTargetSearch}
          onChange={(e) => setPromoTargetSearch(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-slate-900 border border-slate-700 focus:border-blue-500 rounded-xl pl-8 pr-8 py-1.5 text-xs text-white outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setPromoTargetSearch("")}
            title="Hapus pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
          >
            <X size={13} />
          </button>
        )}
      </div>
    );
  };

  useEffect(() => {
    fetchSalePromotions();
  }, []);

  const uniqueItemNames = useMemo(() => {
    const set = new Set<string>();
    (products || []).forEach((p: any) => {
      const name = String(p?.Item || p?.item || p?.name || "").trim();
      if (name) set.add(name);
    });
    return Array.from(set).sort();
  }, [products]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    (products || []).forEach((p: any) => {
      const cat = String(p?.category || p?.Category || "").trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort();
  }, [products]);

  const handleSavePromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManager) {
      alert("Hanya Manager yang dapat mengelola program sale.");
      return;
    }
    if (!promoName.trim() || !promoStartDate) {
      alert("Lengkapi nama program dan tanggal mulai.");
      return;
    }

    if (promoEndDate && promoEndDate < promoStartDate) {
      alert("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }

    const numVal = Number(parseFloat(promoDiscValue));
    if (Number.isNaN(numVal) || numVal === 0) {
      alert("Masukkan nilai diskon yang valid.");
      return;
    }

    if (promoTargetType === "sku" && selectedPromoSkus.length === 0) {
      alert("Pilih minimal 1 SKU.");
      return;
    }
    if (promoTargetType === "item" && selectedPromoItems.length === 0) {
      alert("Pilih minimal 1 Item.");
      return;
    }
    if (promoTargetType === "category" && selectedPromoCategories.length === 0) {
      alert("Pilih minimal 1 Kategori.");
      return;
    }
    if (promoTargetType === "item_part_color" && selectedPromoItemPartColors.length === 0) {
      alert("Pilih minimal 1 kombinasi Item + Part + Color.");
      return;
    }

    const payload = {
      name: promoName.trim(),
      start_date: promoStartDate,
      end_date: promoEndDate ? promoEndDate : null,
      discount_type: promoDiscType,
      discount_value: numVal,
      target_type: promoTargetType,
      skus: promoTargetType === "sku" ? selectedPromoSkus : [],
      items: promoTargetType === "item" ? selectedPromoItems : [],
      item_part_color: promoTargetType === "item_part_color" ? selectedPromoItemPartColors : [],
      categories: promoTargetType === "category" ? selectedPromoCategories : [],
      outlets: promoOutlets.length > 0 ? promoOutlets : ["ALL"],
      is_active: true,
    };

    const { error } = await supabase.from("sale_promotions").insert([payload]);
    if (error) {
      alert(`Gagal menyimpan program sale: ${error.message}`);
      return;
    }

    setPromoName("");
    setPromoStartDate("");
    setPromoEndDate("");
    setPromoDiscValue("10");
    setSelectedPromoSkus([]);
    setSelectedPromoItems([]);
    setSelectedPromoCategories([]);
    fetchSalePromotions();
  };

  const handleTogglePromotionActive = async (promo: SalePromotion) => {
    if (!isManager) return;
    const { error } = await supabase
      .from("sale_promotions")
      .update({ is_active: !promo.is_active })
      .eq("id", promo.id);

    if (!error) fetchSalePromotions();
  };

  const handleDeletePromotion = async (id: string) => {
    if (!isManager) return;
    const { error } = await supabase.from("sale_promotions").delete().eq("id", id);
    if (!error) fetchSalePromotions();
  };

  const handleLogin = async () => {
    const { data: userFromDb } = await supabase
      .from('staff')
      .select('*')
      .eq('pin', loginPin)
      .maybeSingle();

    let user = userFromDb;

    if (!user) {
      if (loginPin === "1234") {
        user = { id: 3, name: 'Manager_Maha', pin: '1234', role: 'maha_manager', outlet_name: 'Maha Lembongan' };
      } else if (loginPin === "1111") {
        user = { id: 1, name: 'Nila R', pin: '1111', role: 'super_admin', outlet_name: 'Maha Lembongan' };
      } else if (loginPin === "2222") {
        user = { id: 2, name: 'Bram Pungky', pin: '2222', role: 'staff', outlet_name: 'Maha Lembongan' };
      }
    }

    if (user) {
      setCurrentUser(user);
      
      if (user.outlet_name) {
        setSelectedOutlet(user.outlet_name);
      }
      
      setLoginPin("");
      setActiveTab("pos");
    } else {
      alert("PIN Salah!");
      setLoginPin("");
    }
  };

  const handleLogout = () => { setCurrentUser(null); setLoginPin(""); };
  const recordActivity = () => setLastActivity(Date.now());

  const groupedProducts = useMemo(() => {
    const search = (searchTerm || "").trim().toLowerCase();

    const filtered = displayedProducts.filter((p) => {
      if (!p) return false;
      if (!search) return true;

      const name = String(p.Item || p.name || "").toLowerCase();
      const part = String(p.Part || p.part || "").toLowerCase();
      const color = String(p.Color || p.color || "").toLowerCase();
      const sku = String(p.sku || p.SKU || "").toLowerCase();

      return (
        name.includes(search) ||
        part.includes(search) ||
        color.includes(search) ||
        sku.includes(search)
      );
    });

    const groups: { [key: string]: any[] } = {};
    filtered.forEach((p) => {
      const key = `${p.Item || p.name}-${p.Part || p.part}-${p.Color || p.color}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    });

    return groups;
  }, [displayedProducts, searchTerm]);

  if (!currentUser) {
    return (
      <div className="relative h-screen bg-[#0f172a] flex items-center justify-center p-4 overflow-hidden">
        {/* Foto latar belakang */}
        <img
          src={BG_PHOTO_URL}
          alt="Latar Belakang Maha POS"
          className="absolute inset-0 w-full h-full object-cover"
        />
        {/* Overlay gelap agar kotak login & teks tetap kontras */}
        <div className="absolute inset-0 bg-[#0f172a]/10 backdrop-blur-[2px]" />

        {/* Kotak login di depan foto */}
        <div className="relative z-10 bg-[#1e293b]/95 p-10 rounded-[3rem] border border-slate-700 w-80 text-center shadow-2xl">
          <img
            src={LOGO_URL}
            alt="Logo Maha"
            className="w-50 h-16 mx-auto mb-3 object-contain rounded-2xl"
          />

          <h1 className="text-white font-black mb-6 uppercase tracking-tighter">
            MAHA POS LOGIN
          </h1>

          <input
            type="password"
            placeholder="PIN"
            className="w-full bg-slate-900 border border-slate-800 rounded-xl py-4 text-center text-white text-2xl mb-4 outline-none focus:border-blue-500"
            value={loginPin}
            onChange={(e) => setLoginPin(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleLogin()}
          />

          <button
            onClick={handleLogin}
            className="w-full bg-blue-600 hover:bg-blue-500 transition-colors text-white py-4 rounded-xl font-black text-xs"
          >
            ENTER SYSTEM
          </button>

          <div className="mt-6 pt-4 border-t border-slate-800/80 space-y-1">
            <p className="text-[11px] text-slate-400">
              © {COPYRIGHT_YEAR} by{" "}
              <span className="font-semibold text-slate-300">{AUTHOR_NAME}</span>
            </p>
            <p className="text-[10px] font-bold tracking-wider uppercase text-slate-500">
              {APP_VERSION}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen md:h-screen bg-[#0f172a] text-slate-200 flex flex-col md:flex-row overflow-x-hidden md:overflow-hidden" onMouseMove={recordActivity}>
      <nav className="w-full md:w-64 bg-[#1e293b] border-b md:border-b-0 md:border-r border-slate-800 flex flex-row md:flex-col items-center justify-between md:justify-start px-4 py-3 md:py-8 shrink-0">
         <div className="px-6 mb-10 hidden md:block">
           <h1 className="font-black text-white text-xl tracking-tighter">MAHA</h1>
           <p className="text-[10px] font-bold text-blue-500 uppercase">The Label</p>
         </div>
         <div className="flex-1 w-full px-4 space-y-2">
           <button onClick={() => setActiveTab("pos")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'pos' ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'hover:bg-slate-800 text-slate-500'}`}><Home size={20}/><span className="hidden md:block font-bold text-sm">POS / Home</span></button>
           {currentUser?.role === 'Manager' && (
             <>
               <button onClick={() => setActiveTab("inventory")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'inventory' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><Package size={20}/><span className="hidden md:block font-bold text-sm">Inventory</span></button>
               <button onClick={() => setActiveTab("reports")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'reports' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><BarChart3 size={20}/><span className="hidden md:block font-bold text-sm">Reports</span></button>
               <button onClick={() => setActiveTab("promotion")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'promotion' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><Package size={20}/><span className="hidden md:block font-bold text-sm">Promotion</span></button>
               <button onClick={() => setActiveTab("users")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'users' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><Users size={20}/><span className="hidden md:block font-bold text-sm">Staff</span></button>
               <button onClick={() => setActiveTab("settings")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'settings' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><Settings size={20}/><span className="hidden md:block font-bold text-sm">Settings</span></button>
             </>
           )}
           {(currentUser?.role === 'Staff' || currentUser?.role === 'General Staff') && (
             <>
               <button onClick={() => setActiveTab("inventory")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'inventory' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><Package size={20}/><span className="hidden md:block font-bold text-sm">Inventory</span></button>
               <button onClick={() => setActiveTab("reports")} className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all ${activeTab === 'reports' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-500'}`}><BarChart3 size={20}/><span className="hidden md:block font-bold text-sm">Reports</span></button>
             </>
           )}
         </div>
         <div className="px-4 w-full"><button onClick={handleLogout} className="w-full flex items-center gap-4 p-4 rounded-2xl text-rose-500 hover:bg-rose-500/10 transition-all"><LogOut size={20}/><span className="hidden md:block font-bold text-sm">Logout</span></button></div>
      </nav>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-20 bg-[#0f172a] border-b border-slate-800 flex items-center justify-between px-8">
          <div className="flex items-center gap-6">
            <h2 className="text-lg font-black text-white uppercase tracking-widest">{activeTab}</h2>
            
            <div className="flex items-center space-x-2 bg-[#1e293b] px-3 py-1.5 rounded-xl border border-slate-700">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Cabang:</span>
              <select
                value={selectedOutlet}
                onChange={(e) => setSelectedOutlet(e.target.value)}
                // Terkunci hanya untuk Admin & Staff
                disabled={
                  currentUser?.role?.toLowerCase() === 'staff' ||
                  currentUser?.role?.toLowerCase() === 'admin'
                }
                className="bg-slate-800 text-xs font-bold text-white focus:outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed rounded-xl px-3 py-2 border border-slate-700"
              >
                {/* Opsi Global hanya untuk Manager & General Staff */}
                {(currentUser?.role?.toLowerCase() === 'manager' ||
                  currentUser?.role?.toLowerCase() === 'general staff' ||
                  currentUser?.role?.toLowerCase() === 'general_staff') && (
                  <option value="ALL" className="text-slate-900 bg-white">
                    Semua Cabang (Global)
                  </option>
                )}

                {outletsList && outletsList.length > 0 ? (
                  outletsList.map((outlet: any, index: number) => {
                    // Extract nama cabang dengan aman
                    const name = typeof outlet === 'string' 
                      ? outlet 
                      : (outlet?.name || outlet?.outlet || outlet?.outlet_name || outlet?.cabang || '');

                    // Extract Key unik
                    const key = typeof outlet === 'object' && outlet !== null
                      ? (outlet.id || outlet.code || outlet.name || index)
                      : (outlet || index);

                    if (!name) return null;

                    return (
                      <option key={key} value={name} className="text-slate-900 bg-white">
                        {name}
                      </option>
                    );
                  })
                ) : (
                  /* Fallback otomatis jika database Supabase belum/gagal ter-load */
                  <>
                    <option value="Maha Lembongan" className="text-slate-900 bg-white">Maha Lembongan</option>
                    <option value="Maha Yogyakarta" className="text-slate-900 bg-white">Maha Yogyakarta</option>
                    <option value="Maha Gili" className="text-slate-900 bg-white">Maha Gili</option>
                    <option value="Maha Amed" className="text-slate-900 bg-white">Maha Amed</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-[#1e293b] px-4 py-2 rounded-2xl border border-slate-800">
            <div className="text-right">
              <p className="text-[9px] font-black text-slate-500 uppercase">
                {currentUser?.role || "-"}
              </p>

              <p className="text-xs font-bold text-white">
                {currentUser?.name || "User"}
              </p>
            </div>
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center font-black text-white">
              {currentUser?.name?.[0] || "U"}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-8">
          {activeTab === 'pos' && (
            <div className="flex gap-8 h-full">
              <div className="flex-1 space-y-6">
                <div className="flex gap-3 items-center">
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
                    <input
                      placeholder="Search products or SKU..."
                      className="w-full pl-12 pr-4 py-4 bg-[#1e293b] border border-slate-800 rounded-2xl text-sm outline-none focus:border-blue-500"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setScannerTarget("pos");
                      setIsScannerOpen(true);
                    }}
                    className="px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase flex items-center gap-1.5 shrink-0 transition-all"
                    title="Scan Barcode SKU ke Keranjang"
                  >
                    <Camera size={16} />
                    <span>Scan SKU</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {Object.values(groupedProducts).map((group, index) => {
                    const displayItem = Array.isArray(group) ? group[0] : group;
                    const skuCode = displayItem?.sku || displayItem?.SKU || "";
                    const unitPrice = parseInt(displayItem?.Price || displayItem?.price || 0) || 0;

                    // Cek promo pada displayItem atau salah satu varian di dalam group
                    let activePromo = getActivePromotionForProduct(displayItem, salePromotions, activeOutlet);
                    if (!activePromo && Array.isArray(group)) {
                      for (const variant of group) {
                        const found = getActivePromotionForProduct(variant, salePromotions, activeOutlet);
                        if (found) {
                          activePromo = found;
                          break;
                        }
                      }
                    }

                    let promoFinalPrice = unitPrice;
                    if (activePromo) {
                      const discVal = Number(activePromo.discount_value) || 0;
                      if (activePromo.discount_type === "percent") {
                        promoFinalPrice = Math.max(
                          0,
                          unitPrice - Math.round((unitPrice * Math.min(100, discVal)) / 100)
                        );
                      } else if (activePromo.discount_type === "sale") {
                        promoFinalPrice = Math.max(0, Math.round(discVal));
                      } else {
                        promoFinalPrice = Math.max(0, unitPrice - Math.min(unitPrice, Math.round(discVal)));
                      }
                    }

                    return (
                      <div
                        key={index}
                        className="p-5 bg-[#1e293b] rounded-[2rem] border border-slate-800 cursor-pointer hover:border-blue-500 transition-all shadow-xl"
                        onClick={() => setSizeModal({ show: true, product: group })}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-white font-black uppercase text-sm tracking-tighter">
                            {displayItem.Item || displayItem.name}
                          </h4>

                          {skuCode && (
                            <span className="text-[10px] font-mono text-slate-400 bg-slate-900/80 border border-slate-700/80 px-1.5 py-0.5 rounded shrink-0">
                              #{skuCode}
                            </span>
                          )}
                        </div>

                        {/* Badge Program Sale aktif */}
                        {activePromo && (
                          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                            <span className="bg-amber-500 text-slate-950 text-[10px] font-black uppercase px-2 py-0.5 rounded-full">
                              SALE{" "}
                              {activePromo.discount_type === "percent"
                                ? `-${activePromo.discount_value}%`
                                : activePromo.discount_type === "sale"
                                  ? `Rp ${Number(activePromo.discount_value).toLocaleString("id-ID")}`
                                  : `-Rp ${Number(activePromo.discount_value).toLocaleString("id-ID")}`}
                            </span>
                            <span className="text-[10px] text-amber-300 font-semibold truncate">
                              {activePromo.name}
                            </span>
                          </div>
                        )}

                        <div className="space-y-1 mt-1.5">
                          <div className="flex gap-2">
                            <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full uppercase">
                              {displayItem.Part || displayItem.part}
                            </span>
                            <span className="text-[10px] bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-full uppercase">
                              {displayItem.Color || displayItem.color}
                            </span>
                          </div>

                          {activePromo ? (
                            <div className="pt-2 flex items-baseline gap-2">
                              <p className="text-emerald-400 font-black text-xs">
                                Rp {promoFinalPrice.toLocaleString()}
                              </p>
                              <p className="text-slate-500 line-through text-[10px]">
                                Rp {unitPrice.toLocaleString()}
                              </p>
                            </div>
                          ) : (
                            <p className="text-blue-500 font-black text-xs pt-2">
                              Rp {unitPrice.toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="w-96 bg-[#1e293b] rounded-[2.5rem] border border-slate-800 flex flex-col overflow-hidden">
                <div className="flex-1 p-6 space-y-4 overflow-y-auto">
                  <div className="p-6 border-b border-slate-800">
                    <h3 className="font-black text-white flex items-center gap-2 mb-4 uppercase text-sm"><ShoppingCart size={18}/> Current Order</h3>
                    <div className="space-y-2">
                      <input placeholder="Customer Name" className="w-full bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs" value={customer.name} onChange={e => setCustomer({...customer, name: e.target.value})}/>
                      <input placeholder="WA (628xxx)" className="w-full bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs" value={customer.contact} onChange={e => setCustomer({...customer, contact: e.target.value})}/>
                      <input placeholder="Email" className="w-full bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs" value={customer.email} onChange={e => setCustomer({...customer, email: e.target.value})}/>
                    </div>
                  </div>
                  {cart.map((item, index) => (
                    <div key={`${item.Item || item.name}-${item.part}-${item.color}-${item.selectedSize}-${index}`} className="flex flex-col mb-4 bg-slate-800/50 p-4 rounded-2xl border border-slate-700">
                      {/* 1. Jumlah -> 2. Item -> 3. Part, Color, Size + SKU kecil di kanan */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex gap-3 min-w-0">
                          <div className="flex items-center justify-center bg-blue-600 text-white w-8 h-8 rounded-full font-bold text-xs shrink-0">
                            {item.qty}x
                          </div>

                          <div className="min-w-0">
                            <h4 className="font-bold text-white uppercase text-sm truncate">
                              {item.Item || item.name}
                            </h4>

                            <p className="text-[10px] text-slate-400">
                              {item.part} - {item.color} - {item.selectedSize}
                            </p>
                          </div>
                        </div>

                        {item.sku && (
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-900/80 border border-slate-700/80 px-1.5 py-0.5 rounded shrink-0">
                            #{item.sku}
                          </span>
                        )}
                      </div>

                      {/* 4. Kotak diskon */}
                      <div className="flex items-center justify-between gap-2 mt-2.5">
                        <span className="text-[11px] text-slate-400">Diskon / pcs:</span>

                        <div className="flex items-center gap-1.5">
                          <div className="flex bg-[#0f172a] p-0.5 rounded-lg border border-slate-700">
                            <button
                              type="button"
                              onClick={() => handleChangeDiscountType(item.sku, "rp")}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                getItemDiscountType(item) === "rp"
                                  ? "bg-amber-500 text-slate-950"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Rp
                            </button>
                            <button
                              type="button"
                              onClick={() => handleChangeDiscountType(item.sku, "percent")}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                getItemDiscountType(item) === "percent"
                                  ? "bg-amber-500 text-slate-950"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              %
                            </button>
                          </div>

                          <input
                            type="text"
                            inputMode="decimal"
                            value={getItemDiscountValue(item)}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => handleChangeDiscountValue(item.sku, e.target.value)}
                            onBlur={(e) => {
                              if (e.target.value === "" || e.target.value === "-") {
                                handleChangeDiscountValue(item.sku, "0");
                              }
                            }}
                            placeholder={getItemDiscountType(item) === "percent" ? "0%" : "0"}
                            className="w-24 bg-[#0f172a] border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-300 font-bold text-right outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>

                      {/* 5. Harga */}
                      <div className="flex items-center justify-between text-xs mt-1.5">
                        <span className="text-slate-400">
                          {item.qty} x Rp {getItemFinalUnitPrice(item).toLocaleString()}
                          {getItemFinalUnitPrice(item) < getItemUnitPrice(item) && (
                            <span className="line-through text-slate-500 ml-1.5">
                              Rp {getItemUnitPrice(item).toLocaleString()}
                            </span>
                          )}
                          {getItemDiscountAmountPerUnit(item) > 0 && (
                            <span className="text-amber-400 text-[10px] ml-1">
                              (-
                              {getItemDiscountType(item) === "percent"
                                ? `${getItemDiscountValue(item)}%`
                                : `Rp ${getItemDiscountAmountPerUnit(item).toLocaleString()}`}
                              )
                            </span>
                          )}
                        </span>
                        <span className="font-black text-emerald-400">
                          Rp {getItemSubtotal(item).toLocaleString()}
                        </span>
                      </div>

                      {/* Harga satuan & coret di cart */}
                      <div className="flex items-start justify-between gap-2 mt-2">
                        <div className="text-left">
                          {getItemDiscountAmountPerUnit(item) !== 0 && (
                            <p className="text-[10px] text-red-400 line-through">
                              Rp {getItemUnitPrice(item).toLocaleString()}
                            </p>
                          )}
                          <p className="font-black text-blue-500">
                            Rp {getItemFinalUnitPrice(item).toLocaleString()}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromCartByIndex(index)}
                          title={`Hapus Item #${index + 1}`}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 hover:text-red-400 transition-colors shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {item.itemDiscValue > 0 && (
                        <div className="mt-1">
                          <span className="bg-red-500/10 text-red-400 text-[9px] px-2 py-0.5 rounded-full font-bold">
                            Item Disc: {item.itemDiscType === 'percent' ? `${item.itemDiscValue}%` : `Rp ${item.itemDiscValue.toLocaleString()}`}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="p-6 bg-[#161e2e] border-t border-slate-800 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Discount</p>
                    <div className="flex gap-2 p-1 bg-[#0f172a] rounded-xl border border-slate-800">
                      <button onClick={() => setDiscountType("nominal")} className={`flex-1 py-2 rounded-lg text-[10px] font-black transition-all ${discountType === "nominal" ? "bg-blue-600 text-white" : "text-slate-500"}`}>RP</button>
                      <button onClick={() => setDiscountType("percent")} className={`flex-1 py-2 rounded-lg text-[10px] font-black transition-all ${discountType === "percent" ? "bg-blue-600 text-white" : "text-slate-500"}`}>%</button>
                      <input type="number" className="w-20 bg-transparent text-right pr-4 text-white font-black outline-none" value={discountValue} onChange={(e) => setDiscountValue(Number(e.target.value))}
                        onFocus={(e) => e.target.select()}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Payment Method</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => setPaymentMethod('Cash')} className={`flex items-center justify-center gap-2 py-3 rounded-xl border font-black text-[10px] transition-all ${paymentMethod === 'Cash' ? 'bg-emerald-600 border-emerald-500 text-white shadow-lg' : 'border-slate-800 text-slate-500'}`}><Banknote size={16}/> CASH</button>
                      <button onClick={() => setPaymentMethod('Cashless')} className={`flex items-center justify-center gap-2 py-3 rounded-xl border font-black text-[10px] transition-all ${paymentMethod === 'Cashless' ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg' : 'border-slate-800 text-slate-500'}`}><Smartphone size={16}/> CASHLESS</button>
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-800">
                    <div className="flex justify-between items-center mb-4"><span className="text-lg font-black text-white">TOTAL</span><span className="text-xl font-black text-blue-500">Rp {totalFinal.toLocaleString()}</span></div>
                    <button onClick={handlePayment} disabled={cart.length === 0} className="w-full bg-blue-600 hover:bg-blue-500 py-4 rounded-2xl font-black text-sm text-white shadow-xl shadow-blue-600/20 active:scale-95 transition-all">PROCESS TRANSACTION</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "inventory" && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-[#1e293b] p-8 rounded-[2.5rem] border border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                    <h3 className="text-white font-black flex items-center gap-2 uppercase">
                      <Plus size={18} />
                      {inventoryMode === "product" ? "TAMBAH PRODUK BARU" : "TAMBAH STOK VIA SKU"}
                    </h3>

                    <div className="flex bg-[#0f172a] p-1 rounded-xl border border-slate-700">
                      <button
                        type="button"
                        onClick={() => {
                          setInventoryMode("product");
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                          inventoryMode === "product"
                            ? "bg-blue-600 text-white"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Tambah Produk
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInventoryMode("stock");
                          setManualName("");
                          setManualPart("");
                          setManualColor("");
                          setManualSize("");
                          setManualPrice("");
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                          inventoryMode === "stock"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Tambah Stok
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleAddManual} className="grid grid-cols-2 gap-4">

                    {/* Pemilih Cabang Wajib */}
                    <div className="col-span-2 space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Cabang Tujuan (Wajib)
                      </label>
                      {selectedOutlet && selectedOutlet !== "ALL" ? (
                        <input
                          type="text"
                          value={targetManualOutlet}
                          disabled
                          className="w-full bg-slate-900/70 border border-slate-700 p-3 rounded-xl text-xs text-blue-400 font-bold cursor-not-allowed"
                        />
                      ) : (
                        <select
                          value={manualOutlet}
                          onChange={(e) => setManualOutlet(e.target.value)}
                          className="w-full bg-[#0f172a] border border-amber-500/50 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          required
                        >
                          <option value="">-- Pilih Cabang Tertentu --</option>
                          {outletsList.map((outlet: any, idx: number) => {
                            const name =
                              typeof outlet === "string"
                                ? outlet
                                : outlet?.name || outlet?.outlet_name || "";
                            if (!name) return null;
                            return (
                              <option key={idx} value={name} className="bg-slate-900 text-white">
                                {name}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </div>

                    <div className="col-span-2 space-y-2">
                      {/* 1. Input atau Scan SKU di paling atas */}
                      <div className="flex gap-2">
                        <input
                          placeholder="Input atau scan SKU Barcode (contoh: 1M00809RED)"
                          className="flex-1 bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualSku}
                          onChange={(e) => setManualSku(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setScannerTarget("inventory");
                            setIsScannerOpen(true);
                          }}
                          className="px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase flex items-center gap-1.5 shrink-0 transition-all"
                          title="Scan Barcode 128 dengan Kamera"
                        >
                          <Camera size={15} />
                          <span>Scan</span>
                        </button>
                      </div>

                      {/* 2. Pencarian manual berdasarkan Item, Part, Color, atau Size di bawah SKU (mode Tambah Stok) */}
                      {inventoryMode === "stock" && (
                        <div className="relative space-y-1.5">
                          <div className="relative">
                            <Search
                              size={14}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                            <input
                              type="text"
                              placeholder={
                                targetManualOutlet
                                  ? `Cari Item, Part, Color, atau Size di ${targetManualOutlet}...`
                                  : "Pilih cabang tujuan terlebih dahulu..."
                              }
                              disabled={!targetManualOutlet}
                              value={manualStockSearch}
                              onChange={(e) => setManualStockSearch(e.target.value)}
                              className="w-full bg-[#0f172a] border border-slate-700 focus:border-emerald-500 disabled:opacity-50 pl-9 pr-8 py-3 rounded-xl text-xs text-white outline-none"
                            />
                            {manualStockSearch && (
                              <button
                                type="button"
                                onClick={() => setManualStockSearch("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                title="Hapus pencarian"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>

                          {/* Daftar Pilihan Produk yang Cocok */}
                          {manualStockSearch.trim() !== "" && (
                            <div className="max-h-48 overflow-y-auto bg-[#0f172a] border border-slate-700 rounded-xl divide-y divide-slate-800 shadow-lg">
                              {filteredStockProducts.length > 0 ? (
                                filteredStockProducts.map((p: any, idx: number) => {
                                  const skuVal = String(p.sku || p.SKU || "").trim();
                                  const isSelected =
                                    skuVal.toLowerCase() === manualSku.trim().toLowerCase();

                                  return (
                                    <button
                                      key={`${p.id || skuVal}-${idx}`}
                                      type="button"
                                      onClick={() => {
                                        setManualSku(skuVal);
                                        setManualStockSearch("");
                                      }}
                                      className={`w-full text-left px-3 py-2.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                                        isSelected
                                          ? "bg-emerald-600/20 text-emerald-300"
                                          : "hover:bg-slate-800/90 text-slate-200"
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <p className="font-bold uppercase truncate">
                                          {p.Item || p.name}{" "}
                                          <span className="text-slate-400 font-normal">
                                            ({p.Part || "-"} • {p.Color || "-"} • {p.Size || "-"})
                                          </span>
                                        </p>
                                        <p className="text-[10px] font-mono text-slate-400">
                                          SKU: {skuVal || "-"}
                                        </p>
                                      </div>
                                      <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                                        Stok: {parseInt(p.Total || 0, 10)}
                                      </span>
                                    </button>
                                  );
                                })
                              ) : (
                                <div className="px-3 py-2.5 text-[11px] text-slate-400">
                                  Produk tidak ditemukan di cabang{" "}
                                  <strong className="text-slate-200">{targetManualOutlet}</strong>.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {inventoryMode === "product" && matchedManualProduct && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-[11px] flex items-center justify-between gap-2">
                          <span>
                            SKU sudah ada di cabang <strong>{targetManualOutlet}</strong>. Silakan pindah ke mode <strong>Tambah Stok</strong>.
                          </span>
                          <button
                            type="button"
                            onClick={() => setInventoryMode("stock")}
                            className="shrink-0 bg-amber-500 text-slate-950 font-black text-[10px] px-2.5 py-1 rounded-lg uppercase"
                          >
                            Ke Tambah Stok
                          </button>
                        </div>
                      )}

                      {inventoryMode === "stock" && manualSku.trim() !== "" && !matchedManualProduct && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[11px] flex items-center justify-between gap-2">
                          <span>
                            SKU tidak ditemukan di cabang <strong>{targetManualOutlet}</strong>. Silakan gunakan mode <strong>Tambah Produk</strong> untuk menambah barang baru.
                          </span>
                          <button
                            type="button"
                            onClick={() => setInventoryMode("product")}
                            className="shrink-0 bg-blue-600 text-white font-black text-[10px] px-2.5 py-1 rounded-lg uppercase"
                          >
                            Tambah Produk
                          </button>
                        </div>
                      )}
                    </div>

                    {inventoryMode === "product" ? (
                      <>
                        <input
                          placeholder="Item Name"
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualName}
                          onChange={(e) => setManualName(e.target.value)}
                          required
                        />
                        <select
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualCategory}
                          onChange={(e) => setManualCategory(e.target.value)}
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input
                          placeholder="Part"
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualPart}
                          onChange={(e) => setManualPart(e.target.value)}
                        />
                        <input
                          placeholder="Color"
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualColor}
                          onChange={(e) => setManualColor(e.target.value)}
                        />
                        <input
                          placeholder="Size"
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualSize}
                          onChange={(e) => setManualSize(e.target.value)}
                          required
                        />
                        <input
                          type="number"
                          placeholder="Price"
                          className="bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualPrice}
                          onChange={(e) => setManualPrice(e.target.value)}
                          required
                        />
                        <input
                          type="number"
                          placeholder="Initial Stock"
                          className="col-span-2 bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-blue-500"
                          value={manualStock}
                          onChange={(e) => setManualStock(e.target.value)}
                          required
                        />
                        <button
                          type="submit"
                          disabled={Boolean(matchedManualProduct)}
                          className="col-span-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 py-3 rounded-xl font-black text-xs uppercase text-white transition-all"
                        >
                          Simpan Produk Baru
                        </button>
                      </>
                    ) : (
                      <>
                        {matchedManualProduct && (
                          <div className="col-span-2 p-4 rounded-2xl bg-[#0f172a] border border-emerald-500/40 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                                Rincian Barang Ditemukan
                              </span>
                              <span className="text-[10px] font-bold text-slate-400">
                                {matchedManualProduct.outlet_name}
                              </span>
                            </div>
                            <p className="text-sm font-black text-white uppercase">
                              {matchedManualProduct.Item || matchedManualProduct.name}
                            </p>
                            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                              <div>Part: <strong className="text-white">{matchedManualProduct.Part || "-"}</strong></div>
                              <div>Color: <strong className="text-white">{matchedManualProduct.Color || "-"}</strong></div>
                              <div>Size: <strong className="text-white">{matchedManualProduct.Size || "-"}</strong></div>
                              <div>Kategori: <strong className="text-white">{matchedManualProduct.Category || "-"}</strong></div>
                              <div>Harga: <strong className="text-blue-400">Rp {Number(matchedManualProduct.Price || 0).toLocaleString()}</strong></div>
                              <div>Stok Saat Ini: <strong className="text-emerald-400">{parseInt(matchedManualProduct.Total || 0, 10)} pcs</strong></div>
                            </div>
                          </div>
                        )}

                        <input
                          type="number"
                          placeholder="Jumlah Stok Ditambahkan"
                          className="col-span-2 bg-[#0f172a] border border-slate-700 p-3 rounded-xl text-xs text-white outline-none focus:border-emerald-500"
                          value={manualStock}
                          onChange={(e) => setManualStock(e.target.value)}
                          required
                        />
                        <button
                          type="submit"
                          disabled={!matchedManualProduct}
                          className="col-span-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 py-3 rounded-xl font-black text-xs uppercase text-white transition-all"
                        >
                          Tambahkan Stok
                        </button>
                      </>
                    )}
                  </form>
                </div>

                <div className="bg-[#1e293b] p-8 rounded-[2.5rem] border border-slate-800 flex flex-col items-center justify-center text-center text-white">
                  <div className="w-16 h-16 bg-blue-600/10 text-blue-500 rounded-full flex items-center justify-center mb-4">
                    <Upload size={32} />
                  </div>
                  <h3 className="font-black mb-2 uppercase tracking-widest">Manajemen Data Stok</h3>
                  <p className="text-slate-500 text-xs mb-6 px-10">
                    Gunakan CSV untuk update massal atau Export untuk laporan stok saat ini.
                  </p>

                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    onChange={handleImportCSV}
                    accept=".csv"
                  />

                  <div className="flex gap-4 w-full px-6">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="flex-1 bg-white text-black py-3 rounded-xl font-black text-[10px] uppercase hover:bg-slate-200 transition-all"
                    >
                      Import CSV
                    </button>

                    <button
                      onClick={() => exportToExcel("inventory", products)}
                      className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-black text-[10px] uppercase hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
                    >
                      Export Excel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}


          {activeTab === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-[#1e293b] p-6 rounded-[2rem] border border-slate-800 shadow-xl">
                <div className="space-y-2">
                  <h3 className="text-white font-black uppercase tracking-widest text-[10px] opacity-50">Filter Periode</h3>
                  <div className="flex gap-2">
                    {['daily', 'monthly', 'custom'].map((type) => (
                      <button
                        key={type}
                        onClick={() => setDateRange(type)}
                        className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${
                          dateRange === type ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                        }`}
                      >
                        {type === 'daily' ? 'Hari Ini' : type === 'monthly' ? 'Bulan Ini' : 'Custom'}
                      </button>
                    ))}
                  </div>
                </div>

                {dateRange === 'custom' && (
                  <div className="flex gap-2 items-center animate-in fade-in slide-in-from-left-4">
                    <input 
                      type="date" 
                      value={customStart} 
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-blue-500"
                    />
                    <span className="text-slate-500 text-xs font-bold font-mono">TO</span>
                    <input 
                      type="date" 
                      value={customEnd} 
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div className="flex gap-3">
                  <button 
                    onClick={() => exportToExcel('sales', getFilteredSales())}
                    className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl text-[10px] font-black transition-all shadow-lg shadow-green-600/20"
                  >
                    <Download size={14} /> EXCEL
                  </button>
                  <button 
                    onClick={() => exportToPDF(getFilteredSales())}
                    className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-[10px] font-black transition-all shadow-lg shadow-rose-600/20"
                  >
                    <Printer size={14} /> PDF
                  </button>
                </div>
              </div>

              <div className="bg-[#1e293b] rounded-[2rem] border border-slate-800 overflow-hidden shadow-2xl">
                <table className="w-full text-left text-xs text-white">
                  <thead className="bg-[#0f172a] text-slate-500 font-black uppercase">
                    <tr>
                      <th className="p-4">Tanggal</th>
                      <th className="p-4 text-center">Qty</th>
                      <th className="p-4">SKU</th>
                      <th className="p-4">Item (Spec)</th>
                      <th className="p-4">PIC / Shift</th>
                      <th className="p-4">Method</th>
                      <th className="p-4 text-right">Total</th>
                      <th className="p-4 text-center">Action</th>
                      {currentUser?.role === 'Manager' && (
                        <th className="p-4 text-center text-red-500">Delete</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {getFilteredSales().length > 0 ? (
                      getFilteredSales().flatMap((s, saleIndex) =>
                        s.items.map((item: any, itemIndex: number) => (
                          <tr
                            key={`${saleIndex}-${itemIndex}`}
                            className="border-t border-slate-800 hover:bg-slate-800/50 transition-colors"
                          >
                            <td className="p-4 text-slate-400 font-mono">
                              {itemIndex === 0 ? (
                                <>
                                  {s.date} <br />
                                  <span className="text-[10px] opacity-50">{s.time}</span>
                                </>
                              ) : (
                                <span className="text-[10px] opacity-20 block text-center">"</span>
                              )}
                            </td>

                            <td className="p-4 font-bold text-blue-500 text-center">
                              {item.qty}
                            </td>

                            <td className="p-4 font-mono text-xs text-slate-300">
                              {item.sku || item.SKU || s.sku || s.SKU || "-"}
                            </td>

                            <td className="p-4">
                              <p className="font-bold text-white uppercase text-[11px]">
                                {item.Item || item.name}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {item.part} | {item.color} | Size: {item.selectedSize || item.size}
                              </p>
                            </td>

                            <td className="p-4 text-slate-400">
                              {itemIndex === 0 ? (
                                <>
                                  {s.staff} <br />
                                  <span className="text-blue-500 text-[10px] font-bold uppercase">{s.shift}</span>
                                </>
                              ) : (
                                <span className="text-[10px] opacity-20 block text-center">"</span>
                              )}
                            </td>

                            <td className="p-4">
                              {itemIndex === 0 ? (
                                <div className="flex items-center gap-2">
                                  <span className="bg-slate-800 px-2 py-1 rounded text-[10px] font-black border border-slate-700">
                                    {s.method}
                                  </span>
                                  {currentUser?.role === 'Manager' && (
                                    <button
                                      onClick={() => editPaymentMethod(s.id, s.method)}
                                      className="text-blue-500 hover:text-blue-400 text-[10px] underline font-bold"
                                    >
                                      EDIT
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[10px] opacity-20 block text-center">"</span>
                              )}
                            </td>

                            <td className="p-4 text-right font-black text-white">
                              Rp {(Number(item.discountedPrice || item.price) * item.qty).toLocaleString()}
                            </td>

                            <td className="p-4 text-center">
                              {itemIndex === 0 && (
                                <div className="flex items-center gap-2 justify-center">
                                  <button
                                    onClick={() => printReceipt(s, true)}
                                    className="text-yellow-400 hover:text-blue-300 text-[10px] underline font-bold"
                                  >
                                    REPRINT
                                  </button>
                                </div>
                              )}
                            </td>

                            {currentUser?.role === 'Manager' && (
                              <td className="p-4 text-center">
                                {itemIndex === 0 ? (
                                  <button
                                    onClick={() => deleteTransaction(s.id)}
                                    className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-lg transition-all"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                ) : null}
                              </td>
                            )}
                          </tr>
                        ))
                      )
                    ) : (
                      <tr>
                        <td
                          colSpan={currentUser?.role === 'Manager' ? 8 : 7}
                          className="p-20 text-center text-slate-500 italic opacity-30 uppercase tracking-widest font-bold"
                        >
                          Tidak ada transaksi pada periode ini
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'promotion' && isManager && (
            <div className="space-y-6">
              <form
                onSubmit={handleSavePromotion}
                className="bg-slate-800/60 border border-slate-700 rounded-2xl p-5 space-y-4"
              >
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Buat Program Sale Baru
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Nama Program</label>
                    <input
                      type="text"
                      value={promoName}
                      onChange={(e) => setPromoName(e.target.value)}
                      placeholder="Contoh: Year End Sale"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Tanggal Mulai</label>
                    <input
                      type="date"
                      value={promoStartDate}
                      onChange={(e) => setPromoStartDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Tanggal Selesai <span className="text-slate-500">(Kosongkan = Seterusnya)</span>
                    </label>
                    <input
                      type="date"
                      value={promoEndDate}
                      onChange={(e) => setPromoEndDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Tipe Diskon</label>
                    <select
                      value={promoDiscType}
                      onChange={(e) => setPromoDiscType(e.target.value as PromoDiscountType)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="percent">Persen (%)</option>
                      <option value="rp">Nominal (Rp)</option>
                      <option value="sale">Harga Sale (Rp)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {promoDiscType === "sale" ? "Harga Sale (Rp)" : "Nilai Diskon"}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={promoDiscValue}
                      onChange={(e) => setPromoDiscValue(e.target.value)}
                      placeholder={
                        promoDiscType === "percent"
                          ? "Contoh: 15"
                          : promoDiscType === "sale"
                            ? "Contoh: 125000"
                            : "Contoh: 25000"
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Target Berdasarkan</label>
                    <select
                      value={promoTargetType}
                      onChange={(e) => setPromoTargetType(e.target.value as SaleTargetType)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="category">By Category</option>
                      <option value="item">By Item</option>
                      <option value="sku">By SKU</option>
                      <option value="item_part_color">By Item + Part + Color</option>
                    </select>
                  </div>
                </div>

                {/* Pilihan Target sesuai target_type */}
                {promoTargetType === "category" && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Pilih Kategori</label>
                    {renderPromoTargetSearchInput("Cari kategori...")}
                    <div className="flex flex-wrap gap-2">
                      {uniqueCategories
                        .filter((cat) =>
                          !promoTargetSearch.trim()
                            ? true
                            : cat.toLowerCase().includes(promoTargetSearch.trim().toLowerCase())
                        )
                        .map((cat) => {
                          const active = selectedPromoCategories.includes(cat);
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() =>
                                setSelectedPromoCategories((prev) =>
                                  active ? prev.filter((x) => x !== cat) : [...prev, cat]
                                )
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                                active
                                  ? "bg-blue-600 border-blue-500 text-white"
                                  : "bg-slate-900 border-slate-700 text-slate-300"
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                {promoTargetType === "item" && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Pilih Item</label>
                    {renderPromoTargetSearchInput("Cari nama item...")}
                    <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-2 bg-slate-900/70 rounded-xl border border-slate-700">
                      {uniqueItemNames
                        .filter((itemName) =>
                          !promoTargetSearch.trim()
                            ? true
                            : itemName.toLowerCase().includes(promoTargetSearch.trim().toLowerCase())
                        )
                        .map((itemName) => {
                          const active = selectedPromoItems.includes(itemName);
                          return (
                            <button
                              key={itemName}
                              type="button"
                              onClick={() =>
                                setSelectedPromoItems((prev) =>
                                  active ? prev.filter((x) => x !== itemName) : [...prev, itemName]
                                )
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                                active
                                  ? "bg-blue-600 border-blue-500 text-white"
                                  : "bg-slate-800 border-slate-700 text-slate-300"
                              }`}
                            >
                              {itemName}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                {promoTargetType === "sku" && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Pilih SKU</label>
                    {renderPromoTargetSearchInput("Cari SKU atau nama item...")}
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto p-2 bg-slate-900/70 rounded-xl border border-slate-700">
                      {(products || []).map((p: any, i: number) => {
                        const skuVal = String(p?.sku || p?.SKU || "").trim();
                        if (!skuVal) return null;
                        const itemLabel = String(p?.Item || p?.item || p?.name || "");
                        const q = promoTargetSearch.trim().toLowerCase();
                        if (q && !skuVal.toLowerCase().includes(q) && !itemLabel.toLowerCase().includes(q)) {
                          return null;
                        }
                        const active = selectedPromoSkus.includes(skuVal);
                        return (
                          <button
                            key={`${skuVal}-${i}`}
                            type="button"
                            onClick={() =>
                              setSelectedPromoSkus((prev) =>
                                active ? prev.filter((x) => x !== skuVal) : [...prev, skuVal]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                              active
                                ? "bg-blue-600 border-blue-500 text-white"
                                : "bg-slate-800 border-slate-700 text-slate-300"
                            }`}
                          >
                            {skuVal} - {itemLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {promoTargetType === "item_part_color" && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      Pilih Gabungan Item + Part + Color
                    </label>
                    {renderPromoTargetSearchInput("Cari item, part, atau color...")}
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto p-2 bg-slate-900/70 rounded-xl border border-slate-700">
                      {uniqueItemPartColors
                        .filter((comboKey) =>
                          !promoTargetSearch.trim()
                            ? true
                            : comboKey.toLowerCase().includes(promoTargetSearch.trim().toLowerCase())
                        )
                        .map((comboKey) => {
                          const active = selectedPromoItemPartColors.includes(comboKey);
                          return (
                            <button
                              key={comboKey}
                              type="button"
                              onClick={() =>
                                setSelectedPromoItemPartColors((prev) =>
                                  active ? prev.filter((x) => x !== comboKey) : [...prev, comboKey]
                                )
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                                active
                                  ? "bg-blue-600 border-blue-500 text-white"
                                  : "bg-slate-800 border-slate-700 text-slate-300"
                              }`}
                            >
                              {comboKey}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white transition"
                  >
                    Simpan Program Sale
                  </button>
                </div>
              </form>

              {/* Daftar Program Sale */}
              <div className="bg-slate-800/60 border border-slate-700 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Daftar Program Sale
                </h3>

                {loadingPromotions ? (
                  <p className="text-xs text-slate-400">Memuat data...</p>
                ) : salePromotions.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada program sale tersimpan.</p>
                ) : (
                  <div className="space-y-2.5">
                    {salePromotions.map((promo) => {
                      const runningNow = isPromotionActiveOnDate(promo);
                      const targets =
                        promo.target_type === "sku"
                          ? promo.skus
                          : promo.target_type === "item"
                            ? promo.items
                            : promo.target_type === "item_part_color"
                              ? promo.item_part_color
                              : promo.categories;

                      return (
                        <div
                          key={promo.id}
                          className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-700/80 rounded-xl p-3.5"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white">{promo.name}</span>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  runningNow
                                    ? "bg-emerald-500/20 text-emerald-400"
                                    : !promo.is_active
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-slate-700 text-slate-300"
                                }`}
                              >
                                {runningNow ? "AKTIF" : !promo.is_active ? "PAUSED" : "DI LUAR PERIODE"}
                              </span>
                            </div>

                            <p className="text-xs text-slate-400">
                              Periode: <strong className="text-slate-200">{promo.start_date}</strong> s/d{" "}
                              <strong className="text-slate-200">
                                {promo.end_date ? promo.end_date : "Seterusnya"}
                              </strong>{" "}
                              • Diskon:{" "}
                              <strong className="text-amber-300">
                                {promo.discount_type === "percent"
                                  ? `${promo.discount_value}%`
                                  : promo.discount_type === "sale"
                                    ? `Harga Sale Rp ${Number(promo.discount_value).toLocaleString("id-ID")}`
                                    : `Rp ${Number(promo.discount_value).toLocaleString("id-ID")}`}
                              </strong>
                            </p>

                            <p className="text-[11px] text-slate-400">
                              Target ({promo.target_type.toUpperCase()}):{" "}
                              <span className="text-slate-200">{(targets || []).join(", ") || "-"}</span>
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleTogglePromotionActive(promo)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                                promo.is_active
                                  ? "border-amber-500/50 text-amber-300 hover:bg-amber-500/10"
                                  : "border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/10"
                              }`}
                            >
                              {promo.is_active ? "Pause" : "Resume"}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeletePromotion(promo.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 text-red-400 hover:bg-red-500/25"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          
          {activeTab === 'users' && (
            <div className="space-y-8">
              <div className="flex justify-between items-center text-white">
                <h3 className="font-black uppercase tracking-widest">Karyawan Aktif</h3>

                <button 
                  onClick={async () => {
                    const name = prompt("Nama Karyawan:");
                    if (!name) return;

                    const pin = prompt("PIN:");
                    if (!pin) return;

                    const roleChoice = prompt(
                      "Pilih Role / Jabatan:\n1. Admin\n2. Staff\n3. Manager\n4. General Admin", 
                      "2"
                    );

                    let role = "Staff"; // Default

                    switch (roleChoice) {
                      case "1":
                        role = "Admin";
                        break;
                      case "2":
                        role = "Staff";
                        break;
                      case "3":
                        role = "Manager";
                        break;
                      case "4":
                        role = "General Admin";
                        break;
                    }

                    // 1. Dapatkan daftar nama cabang secara dinamis dari outletsList
                    const availableOutlets = outletsList.map((item: any) => 
                      typeof item === 'string' ? item : (item?.name || '')
                    ).filter(Boolean);

                    // Buat daftar teks opsi untuk prompt (misal: "1. Maha Lembongan\n2. Maha Yogyakarta\n3. Maha Canggu...")
                    const promptText = "Pilih Cabang Tugas:\n" + 
                      availableOutlets.map((outletName: string, index: number) => `${index + 1}. ${outletName}`).join("\n");

                    const outletChoice = prompt(promptText, "1");
                    if (!outletChoice) return;

                    // 2. Tentukan outlet_name berdasarkan indeks pilihan pengguna
                    const selectedIndex = parseInt(outletChoice, 10) - 1;
                    const outlet_name = availableOutlets[selectedIndex] || availableOutlets[0] || "Maha Lembongan";

                    const generatedId = Math.floor(Date.now() / 1000);

                    const { data, error } = await supabase
                      .from('staff')
                      .insert([
                        { 
                          id: generatedId, 
                          name: name.trim(), 
                          pin: String(pin).trim(), 
                          role,
                          outlet_name
                        }
                      ])
                      .select();

                    if (error) {
                      alert("Gagal menyimpan staff ke Supabase: " + error.message);
                      return;
                    }

                    if (data && data.length > 0) {
                      setStaffList(prev => [...prev, data[0]]);
                      alert(`Karyawan ${name} (${role} - ${outlet_name}) berhasil ditambahkan!`);
                    }
                  }} 
                  className="bg-blue-600 text-white px-6 py-2 rounded-xl font-bold text-[10px] flex items-center gap-2 hover:bg-blue-500 transition-colors"
                >
                  <Plus size={14}/> TAMBAH STAFF
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {staffList.filter(Boolean).map((s, idx) => (
                  <div key={s?.id || idx} className="bg-[#1e293b] p-6 rounded-[2rem] border border-slate-800 flex justify-between items-center group text-white">
                    <div>
                      <p className="font-bold">{s.name}</p>
                      <p className="text-[10px] font-black text-blue-500 uppercase">{s.role}</p>
                      <p className="text-slate-500 font-mono text-xs mt-2 italic">PIN: {s.pin}</p>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={async () => {
                          const newName = prompt("Edit Nama:", s.name);
                          if (!newName) return;

                          const newPin = prompt("Edit PIN:", s.pin);
                          if (!newPin) return;

                          const currentRoleNum = s.role === 'Admin' ? '1' : s.role === 'Manager' ? '3' : s.role === 'General Staff' ? '4' : '2';
                          const roleChoice = prompt("Pilih Role Baru:\n1. Admin\n2. Staff\n3. Manager\n4. General Staff", currentRoleNum);
                          let newRole = s.role;
                          if (roleChoice === "1") newRole = "Admin";
                          else if (roleChoice === "2") newRole = "Staff";
                          else if (roleChoice === "3") newRole = "Manager";
                          else if (roleChoice === "4") newRole = "General Staff";

                          const { error } = await supabase
                            .from('staff')
                            .update({ 
                              name: newName.trim(), 
                              pin: String(newPin).trim(), 
                              role: newRole 
                            })
                            .eq('id', s.id);

                          if (error) {
                            alert("Gagal mengupdate staff: " + error.message);
                            return;
                          }

                          setStaffList(staffList.map(st => st?.id === s?.id ? { ...st, name: newName, pin: newPin, role: newRole } : st));
                          alert(`Data ${newName} berhasil diubah!`);
                        }} 
                        className="text-slate-400 hover:text-white transition-colors"
                      >
                        <Settings size={14}/>
                      </button>

                      {s.name !== 'Manager_Maha' && (
                        <button 
                          onClick={async () => {
                            if (confirm(`Yakin ingin menghapus ${s.name}?`)) {
                              const { error } = await supabase
                                .from('staff')
                                .delete()
                                .eq('id', s.id);

                              if (error) {
                                alert("Gagal menghapus staff: " + error.message);
                                return;
                              }

                              setStaffList(staffList.filter(st => st?.id !== s?.id));
                            }
                          }} 
                          className="text-slate-600 hover:text-rose-500 transition-colors"
                        >
                          <Trash2 size={18}/>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="max-w-2xl mx-auto bg-[#1e293b] p-8 rounded-[2.5rem] border border-slate-800 text-white space-y-8">

              {/* HANYA MANAGER YANG BISA LIHAT & AKSES FORM TAMBAH CABANG */}
                {isManager && (
                  <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border shadow-sm my-4">
                    <h3 className="text-sm font-bold text-gray-800 dark:text-white uppercase mb-4">
                      Tambah Cabang Baru (Khusus Manager)
                    </h3>
                    <form onSubmit={handleAddNewOutlet} className="flex gap-3">
                      <input
                        type="text"
                        placeholder="Nama Cabang (contoh: Maha Canggu)"
                        value={newOutletName}
                        onChange={(e) => setNewOutletName(e.target.value)}
                        className="flex-1 p-3 rounded-xl border dark:bg-zinc-800 text-sm"
                        required
                      />
                      <button
                        type="submit"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-xl text-xs font-bold uppercase transition-all"
                      >
                        + Tambah Cabang
                      </button>
                    </form>
                  </div>
                )}

              <div>
                <h3 className="font-black mb-6 uppercase tracking-widest">Store Settings</h3>

                <div className="space-y-6">
                  {/* 1. Pemilih Cabang yang Ingin Diatur */}
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase ml-2">Pilih Cabang Yang Diatur</label>
                    <select
                      value={selectedOutlet !== 'ALL' ? selectedOutlet : (currentUser?.outlet || '')}
                      onChange={(e) => {
                        const selected = e.target.value;
                        setSelectedOutlet(selected);
                        fetchShopSettings(selected);
                      }}
                      className="w-full bg-[#0f172a] border border-slate-700 p-4 rounded-2xl text-xs mt-1 text-white font-bold"
                    >
                      {outletsList.map((item: any, idx: number) => {
                        const name = typeof item === 'string' ? item : (item?.name || '');
                        if (!name) return null;
                        return (
                          <option key={idx} value={name} className="bg-slate-900 text-white">
                            {name}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* 2. Upload Logo Struk */}
                  <div className="flex flex-col items-center p-6 border-2 border-dashed border-slate-700 rounded-3xl">
                    {shopDetails.logo ? (
                      <img src={shopDetails.logo} alt="Logo Toko" className="h-20 object-contain mb-4 rounded-lg" />
                    ) : (
                      <div className="w-20 h-20 bg-slate-800 rounded-2xl mb-4 flex items-center justify-center text-slate-500 italic text-xs">No Logo</div>
                    )}
                    <input 
                      type="file" 
                      ref={logoInputRef} 
                      className="hidden" 
                      accept="image/*" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          // Batasi ukuran file mentah maksimal 2MB sebelum proses
                          if (file.size > 2 * 1024 * 1024) {
                            alert("Ukuran gambar terlalu besar! Harap pilih gambar di bawah 2MB.");
                            return;
                          }

                          const reader = new FileReader();
                          reader.onloadend = () => {
                            const img = new Image();
                            img.src = reader.result as string;
                            img.onload = () => {
                              const canvas = document.createElement("canvas");
                              const ctx = canvas.getContext("2d");

                              // Struk kasir hanya butuh lebar maksimal 200px - 250px
                              const maxWidth = 200; 
                              const scale = maxWidth / img.width;
                              canvas.width = maxWidth;
                              canvas.height = img.height * scale;

                              ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

                              // Kompresi kualitas gambar menjadi 0.5 (50%) agar file sangat ringan (< 30-50 KB)
                              const compressedBase64 = canvas.toDataURL("image/jpeg", 0.5);
                              
                              setShopDetails(prev => ({ ...prev, logo: compressedBase64 }));
                            };
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                    <button 
                      onClick={() => logoInputRef.current?.click()} 
                      className="bg-blue-600 px-6 py-2 rounded-xl text-[10px] font-black uppercase text-white hover:bg-blue-500 transition-colors"
                    >
                      Upload Logo Struk
                    </button>
                  </div>

                  {/* 3. Form Input Alamat & Kontak */}
                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase ml-2">Alamat Toko</label>
                      <input 
                        className="w-full bg-[#0f172a] border border-slate-700 p-4 rounded-2xl text-xs mt-1 text-white" 
                        value={shopDetails.address || ''} 
                        onChange={(e) => setShopDetails({ ...shopDetails, address: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] font-black text-slate-500 uppercase ml-2">WhatsApp</label>
                        <input 
                          className="w-full bg-[#0f172a] border border-slate-700 p-4 rounded-2xl text-xs mt-1 text-white" 
                          value={shopDetails.phone || ''} 
                          onChange={(e) => setShopDetails({ ...shopDetails, phone: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-black text-slate-500 uppercase ml-2">Instagram</label>
                        <input 
                          className="w-full bg-[#0f172a] border border-slate-700 p-4 rounded-2xl text-xs mt-1 text-white" 
                          value={shopDetails.ig || ''} 
                          onChange={(e) => setShopDetails({ ...shopDetails, ig: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4. Tombol Simpan Berdasarkan Cabang */}
                  <button
                    onClick={async () => {
                      try {
                        const currentTargetOutlet = selectedOutlet !== 'ALL' 
                          ? selectedOutlet 
                          : (currentUser?.outlet || 'Maha Lembongan');

                        const { error } = await supabase
                          .from('shop_settings')
                          .upsert([
                            {
                              outlet_name: currentTargetOutlet, // <-- Disimpan berdasarkan nama cabang
                              logo: shopDetails.logo || null,
                              address: shopDetails.address || '',
                              phone: shopDetails.phone || '',
                              ig: shopDetails.ig || '',
                              updated_at: new Date()
                            }
                          ], { onConflict: 'outlet_name' });

                        if (error) {
                          alert("Gagal menyimpan ke Supabase: " + error.message);
                          return;
                        }

                        alert(`Pengaturan & Logo untuk cabang "${currentTargetOutlet}" berhasil disimpan!`);
                      } catch (err: any) {
                        alert("Terjadi kesalahan: " + err.message);
                      }
                    }}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/20"
                  >
                    SIMPAN PENGATURAN TOKO
                  </button>
                </div>
              </div>

              <div className="bg-rose-500/5 p-8 rounded-[2.5rem] border border-rose-500/20">
                <h3 className="text-rose-500 font-black mb-2 uppercase text-xs">Zona Bahaya</h3>
                <p className="text-slate-500 text-[10px] mb-6">Menghapus semua data stok, riwayat penjualan, dan pengaturan toko secara permanen.</p>
                <button 
                  onClick={resetSystem} 
                  className="bg-rose-600 hover:bg-rose-700 text-white px-6 py-3 rounded-xl font-black text-[10px] transition-all shadow-lg shadow-rose-600/20 uppercase"
                >
                  RESET SELURUH SISTEM
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Struk Asli */}
      {showReceipt && lastTransaction && (() => {
        const itemsList = Array.isArray(lastTransaction.items) ? lastTransaction.items : [];

        const computedSubtotal =
          Number(lastTransaction.subtotal) > 0
            ? Number(lastTransaction.subtotal)
            : itemsList.reduce((acc: number, it: any) => {
                const qty = Math.max(1, Number(it?.qty || 1));
                const unitPrice = Math.max(0, Number(it?.Price ?? it?.price ?? 0) || 0);
                return acc + unitPrice * qty;
              }, 0);

        const computedTotal =
          lastTransaction.total !== undefined && lastTransaction.total !== null
            ? Number(lastTransaction.total)
            : Math.max(0, computedSubtotal - Number(lastTransaction.discount || 0));

        const totalDiscountReceipt = Math.round(computedSubtotal - computedTotal);

        return (
          <div className="fixed inset-0 bg-[#0f172a]/95 backdrop-blur-md z-[500] flex items-center justify-center p-4">
            <div className="bg-white text-slate-900 w-full max-w-[350px] rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col">
              <div ref={receiptRef}>
                <div className="bg-slate-50 p-8 text-center border-b border-dashed border-slate-200">
                  {shopDetails.logo ? (
                    <img src={shopDetails.logo} alt="Logo" className="h-16 mx-auto mb-3 object-contain" />
                  ) : (
                    <div className="w-12 h-12 bg-black rounded-xl mx-auto mb-3 flex items-center justify-center text-white font-black italic text-xl">M</div>
                  )}
                  <h2 className="font-black text-lg tracking-tighter uppercase">MAHA THE LABEL</h2>
                  <div className="mt-2 space-y-0.5">
                    <p className="text-[8px] text-slate-600 font-medium leading-tight">{shopDetails.address}</p>
                    <p className="text-[8px] text-slate-600 font-medium">{shopDetails.phone}</p>
                    <p className="text-[8px] text-slate-600 font-bold">IG: {shopDetails.ig}</p>
                  </div>
                  <p className="text-[7px] text-blue-500 font-black uppercase tracking-[0.2em] mt-4 border-t pt-2 border-slate-200">Store Receipt</p>
                </div>

                <div className="p-8 space-y-4 font-mono text-[10px]">
                  <div className="flex justify-between border-b pb-2 text-slate-400">
                    <span>{lastTransaction.id}</span>
                    <span>{lastTransaction.date} {lastTransaction.time}</span>
                  </div>
                  <div className="space-y-2 py-2">
                    {itemsList.map((it: any, idx: number) => {
                      const formatText = (txt: string) => {
                        if (!txt) return "";
                        return txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase();
                      };
                      const itemSku = String(
                        it?.sku || it?.SKU || it?.kode_sku || it?.barcode || ""
                      ).trim();

                      return (
                        <div key={idx} className="flex flex-col mb-2">
                          <div className="flex justify-between">
                            <span className="flex-1 leading-tight">
                              {itemSku && (
                                <span className="text-[8px] mr-1">{itemSku}</span>
                              )}
                              <strong className="font-black">{it.Item || it.name}</strong>
                              <span>
                                {" "}{formatText(it.part)} {formatText(it.color)} ({String(it.selectedSize || it.size || "").toUpperCase()})
                              </span>
                              <span className="ml-1 text-slate-500">x{it.qty}</span>
                            </span>
                            <span className="font-bold ml-2">
                              {(Number(it.Price ?? it.price ?? 0) * Number(it.qty || 1)).toLocaleString()}
                            </span>
                          </div>

                          {(() => {
                            const discNotes = getItemDiscountNotes(it, itemsList, computedTotal);
                            if (discNotes.length === 0) return null;
                            return (
                              <div className="text-[8px] text-rose-600 pl-2 mt-0.5 leading-tight">
                                {discNotes.join(" · ")}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                  
                  <div className="border-t border-dashed pt-4 space-y-1">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{computedSubtotal.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-rose-600">
                      <span>Discount</span>
                      <span>
                        {totalDiscountReceipt < 0
                          ? `+${Math.abs(totalDiscountReceipt).toLocaleString()}`
                          : `-${totalDiscountReceipt.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="flex justify-between font-black text-sm pt-2 border-t mt-2">
                      <span>TOTAL</span>
                      <span>Rp {computedTotal.toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="pt-4 text-[9px] text-slate-500">
                    <p>Payment: <span className="font-bold">{lastTransaction.method}</span></p>
                    <p>Staff: <span className="font-bold">{lastTransaction.staff}</span></p>
                    <p>Customer: <span className="font-bold uppercase">{lastTransaction.customer?.name || "GUEST"}</span></p>
                  </div>
                  <div className="text-center pt-6 italic text-slate-400">Thank you for your purchase</div>
                </div>
              </div>

              <div className="p-6 bg-slate-50 flex gap-2">
                <button onClick={handlePrint} className="flex-1 flex flex-col items-center gap-1 p-3 bg-white rounded-2xl hover:bg-blue-50 border border-slate-100"><Printer size={16} className="text-blue-600"/><span className="text-[8px] font-black">PRINT</span></button>
                <button onClick={sendWhatsApp} className="flex-1 flex flex-col items-center gap-1 p-3 bg-white rounded-2xl hover:bg-blue-50 border border-slate-100"><Send size={16} className="text-emerald-600"/><span className="text-[8px] font-black">WA</span></button>
                <button onClick={sendEmail} className="flex-1 flex flex-col items-center gap-1 p-3 bg-white rounded-2xl hover:bg-blue-50 border border-slate-100"><Mail size={16} className="text-indigo-600"/><span className="text-[8px] font-black">EMAIL</span></button>
                <button 
                  onClick={() => {
                    setShowReceipt(false);
                    setDiscountType('percent');
                    setDiscountValue(0);
                  }} 
                  className="flex-1 flex flex-col items-center gap-1 p-3 bg-slate-900 rounded-2xl hover:bg-black transition-colors text-white"
                >
                  <X size={16}/>
                  <span className="text-[8px] font-black uppercase">CLOSE</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {sizeModal.show && sizeModal.product && (
        <div className="fixed inset-0 bg-[#0f172a]/90 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-[#1e293b] p-8 rounded-[3rem] border border-slate-700 w-full max-w-md">
            <div className="flex justify-between items-center mb-6 text-white">
              <h2 className="font-black uppercase">{sizeModal.product[0]?.Item || sizeModal.product[0]?.name || "Pilih Ukuran"}</h2>
              <button
                onClick={() => setSizeModal({show: false, product: null})}
                className="text-slate-500 hover:text-white"
              >
                <X />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {Array.isArray(sizeModal.product) && sizeModal.product.map((variant, i) => {
                const stokTersedia = parseInt(variant.Total || variant.stock || 0);

                return (
                  <button
                    key={i}
                    disabled={stokTersedia <= 0}
                    onClick={() => {
                      const currentItemInCart = cart.find(c => 
                        (c.Item || c.name) === (variant.Item || variant.name) && 
                        (c.selectedSize || "").toString().trim().toUpperCase() === (variant.Size || variant.size || "").toString().trim().toUpperCase() && 
                        (c.color || "").toString().trim() === (variant.Color || variant.color || "").toString().trim() &&
                        (c.part || "").toString().trim() === (variant.Part || variant.part || "").toString().trim()
                      );
                      
                      const currentQty = currentItemInCart ? currentItemInCart.qty : 0;

                      if (currentQty >= stokTersedia) {
                        alert(`GAGAL: Stok ${variant.Item || variant.name} (${variant.Size || variant.size}) terbatas!\n\nMaksimal: ${stokTersedia} pcs\nDi keranjang: ${currentQty} pcs`);
                        return;
                      }

                      addToCart(
                        variant,
                        variant.Part || variant.part || "",
                        variant.Color || variant.color || "",
                        variant.Size || variant.size || "",
                        itemDiscValue !== 0 ? itemDiscType : undefined,
                        itemDiscValue !== 0 ? itemDiscValue : undefined
                      );

                      setItemDiscValue(0);
                      setItemDiscType('percent');
                      setSizeModal({show: false, product: null});
                    }}
                    className={`p-4 rounded-2xl border text-sm font-black flex justify-between items-center transition-all ${
                      stokTersedia > 0
                        ? "border-slate-700 hover:border-blue-500 text-white hover:bg-blue-500/10"
                        : "opacity-20 cursor-not-allowed bg-slate-900"
                    }`}
                  >
                    <div className="flex flex-col items-start">
                      <span>{variant.Size || variant.size}</span>
                      <span className="text-[10px] text-slate-400 font-normal">{variant.Color || variant.color}</span>
                    </div>
                    <span className="text-[10px] text-blue-500">{stokTersedia} pcs</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Barcode128ScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={(code) => {
          if (scannerTarget === "pos") {
            handlePosBarcodeScan(code);
          } else {
            setManualSku(code);
          }
        }}
      />
    </div>
  );
}