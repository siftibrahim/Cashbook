import React, { useState, useEffect, useRef } from 'react';
import { Customer, CustomerCategory, StoreProfile } from '../types';
import { getBusinessProfile } from '../utils/businessProfile';
import { compressAndUploadImage } from '../utils/imageCompress';
import { UserPlus, UserCheck, X, Phone, AlertCircle, CheckCircle2, Camera, Upload, Trash2, Loader2 } from 'lucide-react';

interface CustomerModalProps {
  isOpen: boolean;
  store?: StoreProfile;
  onClose: () => void;
  onSave: (data: {
    name: string;
    phone: string;
    address: string;
    openingBalance: number;
    category?: CustomerCategory;
    creditLimit?: number;
    notes?: string;
    memberNo?: string;
    samityCenter?: string;
    fieldOfficer?: string;
    nidNumber?: string;
    fatherName?: string;
    motherName?: string;
    dateOfBirth?: string;
    nidAddress?: string;
    nomineeName?: string;
    nomineeRelation?: string;
    nomineePhone?: string;
    nomineeNid?: string;
    nomineeAddress?: string;
    nomineePhotoUrl?: string;
    guarantorName?: string;
    guarantorRelation?: string;
    guarantorPhone?: string;
    guarantorNid?: string;
    guarantorOccupation?: string;
    guarantorAddress?: string;
    guarantorPhotoUrl?: string;
    photoUrl?: string;
    installmentFrequency?: 'daily' | 'weekly' | 'monthly';
    installmentAmount?: number;
    savingsBalance?: number;
    dpsBalance?: number;
    dpsMonthlyAmount?: number;
    fdrBalance?: number;
    fdrProfitRate?: number;
    fdrStartDate?: string;
    fdrMaturityDate?: string;
    shareBalance?: number;
    nextInstallmentDate?: string;
    partyShopName?: string;
    srName?: string;
  }) => void;
  editCustomer: Customer | null;
  existingCustomers: Customer[];
  isFieldOfficer?: boolean;
  officerAssignedCenters?: string[];
  officerName?: string;
}

// Convert Bangla numerals (০-৯) to English (0-9)
export const normalizeToEnglishDigits = (str: string): string => {
  if (!str) return '';
  const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return str.replace(/[০-৯]/g, (d) => banglaDigits.indexOf(d).toString());
};

// Utility to normalize 11-digit phone numbers for accurate comparison
export const normalizePhoneNumber = (phoneStr: string): string => {
  if (!phoneStr) return '';
  const eng = normalizeToEnglishDigits(phoneStr);
  let cleaned = eng.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('8801') && cleaned.length >= 13) {
    cleaned = cleaned.substring(2);
  }
  return cleaned;
};

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  store,
  onClose,
  onSave,
  editCustomer: initialEditCustomer,
  existingCustomers,
  isFieldOfficer = false,
  officerAssignedCenters = [],
  officerName = '',
}) => {
  const biz = getBusinessProfile(store?.businessType);
  const [currentEditCustomer, setCurrentEditCustomer] = useState<Customer | null>(initialEditCustomer);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [category, setCategory] = useState<CustomerCategory>('regular');
  const defaultLimitVal =
    store?.defaultCreditLimit !== undefined ? store.defaultCreditLimit : biz.terms.defaultCreditLimit;
  const [creditLimit, setCreditLimit] = useState(String(defaultLimitVal > 0 ? defaultLimitVal : 10000));
  const [isUnlimitedLimit, setIsUnlimitedLimit] = useState(defaultLimitVal === 0);
  const [notes, setNotes] = useState('');
  // NGO/Somity fields
  const [memberNo, setMemberNo] = useState('');
  const [samityCenter, setSamityCenter] = useState('');
  const [fieldOfficer, setFieldOfficer] = useState('');
  const [nidNumber, setNidNumber] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nidAddress, setNidAddress] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelation, setNomineeRelation] = useState('');
  const [nomineePhone, setNomineePhone] = useState('');
  const [nomineeNid, setNomineeNid] = useState('');
  const [nomineeAddress, setNomineeAddress] = useState('');
  const [nomineePhotoUrl, setNomineePhotoUrl] = useState('');
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorRelation, setGuarantorRelation] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');
  const [guarantorNid, setGuarantorNid] = useState('');
  const [guarantorOccupation, setGuarantorOccupation] = useState('');
  const [guarantorAddress, setGuarantorAddress] = useState('');
  const [guarantorPhotoUrl, setGuarantorPhotoUrl] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingNomineePhoto, setUploadingNomineePhoto] = useState(false);
  const [uploadingGuarantorPhoto, setUploadingGuarantorPhoto] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const nomineePhotoInputRef = useRef<HTMLInputElement>(null);
  const guarantorPhotoInputRef = useRef<HTMLInputElement>(null);

  const [installmentFrequency, setInstallmentFrequency] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [installmentAmount, setInstallmentAmount] = useState('');
  const [savingsBalance, setSavingsBalance] = useState('0');
  const [dpsBalance, setDpsBalance] = useState('0');
  const [dpsMonthlyAmount, setDpsMonthlyAmount] = useState('');
  const [fdrBalance, setFdrBalance] = useState('0');
  const [fdrProfitRate, setFdrProfitRate] = useState('');
  const [fdrMaturityDate, setFdrMaturityDate] = useState('');
  const [shareBalance, setShareBalance] = useState('0');
  const [nextInstallmentDate, setNextInstallmentDate] = useState('');
  // Dealer fields
  const [partyShopName, setPartyShopName] = useState('');
  const [srName, setSrName] = useState('');

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [duplicateCustomer, setDuplicateCustomer] = useState<Customer | null>(null);

  const wasOpenRef = useRef(false);
  const prevEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    setCurrentEditCustomer(initialEditCustomer);
  }, [initialEditCustomer, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      prevEditIdRef.current = null;
      return;
    }

    const targetId = initialEditCustomer?.id || null;
    const justOpened = !wasOpenRef.current;
    const switchedTarget = targetId !== prevEditIdRef.current;

    if (!justOpened && !switchedTarget) {
      return;
    }

    wasOpenRef.current = true;
    prevEditIdRef.current = targetId;

    const storeDef =
      store?.defaultCreditLimit !== undefined ? store.defaultCreditLimit : biz.terms.defaultCreditLimit;
    if (initialEditCustomer) {
      const custLimit =
        initialEditCustomer.creditLimit !== undefined ? Number(initialEditCustomer.creditLimit) : storeDef;
      setName(initialEditCustomer.name || '');
      setPhone(initialEditCustomer.phone || '');
      setAddress(initialEditCustomer.address || '');
      setCategory(initialEditCustomer.category || 'regular');
      setIsUnlimitedLimit(custLimit === 0);
      setCreditLimit(custLimit > 0 ? String(custLimit) : String(storeDef > 0 ? storeDef : 10000));
      setNotes(initialEditCustomer.notes || '');
      setOpeningBalance('0');
      setMemberNo(initialEditCustomer.memberNo || '');
      setSamityCenter(
        initialEditCustomer.samityCenter ||
          (isFieldOfficer && officerAssignedCenters.length > 0 ? officerAssignedCenters[0] : '')
      );
      setFieldOfficer(initialEditCustomer.fieldOfficer || (isFieldOfficer ? officerName : ''));
      setNidNumber(initialEditCustomer.nidNumber || '');
      setFatherName(initialEditCustomer.fatherName || '');
      setMotherName(initialEditCustomer.motherName || '');
      setDateOfBirth(initialEditCustomer.dateOfBirth || '');
      setNidAddress(initialEditCustomer.nidAddress || '');
      setNomineeName(initialEditCustomer.nomineeName || '');
      setNomineeRelation(initialEditCustomer.nomineeRelation || '');
      setNomineePhone(initialEditCustomer.nomineePhone || '');
      setNomineeNid(initialEditCustomer.nomineeNid || '');
      setNomineeAddress(initialEditCustomer.nomineeAddress || '');
      setNomineePhotoUrl(initialEditCustomer.nomineePhotoUrl || '');
      setGuarantorName(initialEditCustomer.guarantorName || '');
      setGuarantorRelation(initialEditCustomer.guarantorRelation || '');
      setGuarantorPhone(initialEditCustomer.guarantorPhone || '');
      setGuarantorNid(initialEditCustomer.guarantorNid || '');
      setGuarantorOccupation(initialEditCustomer.guarantorOccupation || '');
      setGuarantorAddress(initialEditCustomer.guarantorAddress || '');
      setGuarantorPhotoUrl(initialEditCustomer.guarantorPhotoUrl || '');
      setPhotoUrl(initialEditCustomer.photoUrl || '');
      setInstallmentFrequency(initialEditCustomer.installmentFrequency || 'weekly');
      setInstallmentAmount(initialEditCustomer.installmentAmount ? String(initialEditCustomer.installmentAmount) : '');
      setSavingsBalance(initialEditCustomer.savingsBalance !== undefined ? String(initialEditCustomer.savingsBalance) : '0');
      setDpsBalance(initialEditCustomer.dpsBalance !== undefined ? String(initialEditCustomer.dpsBalance) : '0');
      setDpsMonthlyAmount(initialEditCustomer.dpsMonthlyAmount ? String(initialEditCustomer.dpsMonthlyAmount) : '');
      setFdrBalance(initialEditCustomer.fdrBalance !== undefined ? String(initialEditCustomer.fdrBalance) : '0');
      setFdrProfitRate(initialEditCustomer.fdrProfitRate ? String(initialEditCustomer.fdrProfitRate) : '');
      setFdrMaturityDate(initialEditCustomer.fdrMaturityDate || '');
      setShareBalance(initialEditCustomer.shareBalance !== undefined ? String(initialEditCustomer.shareBalance) : '0');
      setNextInstallmentDate(initialEditCustomer.nextInstallmentDate || '');
      setPartyShopName(initialEditCustomer.partyShopName || '');
      setSrName(initialEditCustomer.srName || '');
    } else {
      setName('');
      setPhone('');
      setAddress('');
      setCategory('regular');
      setIsUnlimitedLimit(storeDef === 0);
      setCreditLimit(storeDef > 0 ? String(storeDef) : String(biz.terms.defaultCreditLimit));
      setNotes('');
      setOpeningBalance('0');
      setMemberNo('');
      setSamityCenter(isFieldOfficer && officerAssignedCenters.length > 0 ? officerAssignedCenters[0] : '');
      setFieldOfficer(isFieldOfficer ? officerName : '');
      setNidNumber('');
      setFatherName('');
      setMotherName('');
      setDateOfBirth('');
      setNidAddress('');
      setNomineeName('');
      setNomineeRelation('');
      setNomineePhone('');
      setNomineeNid('');
      setNomineeAddress('');
      setNomineePhotoUrl('');
      setGuarantorName('');
      setGuarantorRelation('');
      setGuarantorPhone('');
      setGuarantorNid('');
      setGuarantorOccupation('');
      setGuarantorAddress('');
      setGuarantorPhotoUrl('');
      setPhotoUrl('');
      setInstallmentFrequency('weekly');
      setInstallmentAmount('');
      setSavingsBalance('0');
      setDpsBalance('0');
      setDpsMonthlyAmount('');
      setFdrBalance('0');
      setFdrProfitRate('');
      setFdrMaturityDate('');
      setShareBalance('0');
      setNextInstallmentDate('');
      setPartyShopName('');
      setSrName('');
    }
    setPhoneError(null);
    setDuplicateCustomer(null);
    setMediaError(null);
  }, [initialEditCustomer, isOpen, biz.terms.defaultCreditLimit, store?.defaultCreditLimit, isFieldOfficer, officerAssignedCenters, officerName]);

  // Real-time 11-digit & duplicate validation
  useEffect(() => {
    const rawPhone = phone.trim();
    if (!rawPhone) {
      setPhoneError(`${biz.terms.customerSingular}-এর ১১ ডিজিটের মোবাইল নম্বর প্রদান বাধ্যতামূলক`);
      setDuplicateCustomer(null);
      return;
    }

    const normPhone = normalizePhoneNumber(rawPhone);

    // Check duplicate phone in existing customer list
    const dup = existingCustomers.find((c) => {
      if (currentEditCustomer && c.id === currentEditCustomer.id) return false;
      const cNorm = normalizePhoneNumber(c.phone || '');
      return cNorm.length === 11 && cNorm === normPhone;
    });

    if (dup) {
      setDuplicateCustomer(dup);
      setPhoneError(`❌ এই ১১ ডিজিটের মোবাইল নম্বরটি (${dup.name}) এর জন্য ইতিমধ্যে ব্যবহৃত হয়েছে।`);
    } else {
      setDuplicateCustomer(null);
      if (normPhone.length !== 11 || !normPhone.startsWith('01')) {
        setPhoneError('মোবাইল নম্বরটি অবশ্যই সঠিক ১১ ডিজিটের হতে হবে (যেমন: 017XXXXXXXX)');
      } else {
        setPhoneError(null);
      }
    }
  }, [phone, existingCustomers, currentEditCustomer, biz.terms.customerSingular]);

  if (!isOpen) return null;

  const rawPhone = phone.trim();
  const normPhone = normalizePhoneNumber(rawPhone);
  const isPhoneValid = normPhone.length === 11 && normPhone.startsWith('01') && !duplicateCustomer;
  const isFormValid =
    name.trim().length > 0 &&
    isPhoneValid &&
    !uploadingPhoto &&
    !uploadingNomineePhoto &&
    !uploadingGuarantorPhoto;

  const handleImagePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'member_photo' | 'nominee_photo' | 'guarantor_photo'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    if (kind === 'member_photo') setUploadingPhoto(true);
    else if (kind === 'nominee_photo') setUploadingNomineePhoto(true);
    else setUploadingGuarantorPhoto(true);
    try {
      const res = await compressAndUploadImage(file, kind);
      if (kind === 'member_photo') setPhotoUrl(res.url);
      else if (kind === 'nominee_photo') setNomineePhotoUrl(res.url);
      else setGuarantorPhotoUrl(res.url);
    } catch (err: any) {
      setMediaError(err?.message || 'ছবি আপলোড করতে সমস্যা হয়েছে');
    } finally {
      if (kind === 'member_photo') setUploadingPhoto(false);
      else if (kind === 'nominee_photo') setUploadingNomineePhoto(false);
      else setUploadingGuarantorPhoto(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    const parsedNum = parseFloat(creditLimit);
    const resolvedLimit = isUnlimitedLimit
      ? 0
      : !isNaN(parsedNum) && parsedNum >= 0
      ? parsedNum
      : biz.terms.defaultCreditLimit;

    onSave({
      name: name.trim(),
      phone: rawPhone,
      address: address.trim(),
      openingBalance: parseFloat(openingBalance) || 0,
      category,
      creditLimit: resolvedLimit,
      notes: notes.trim(),
      ...(biz.features.isNgoSomity
        ? {
            memberNo: memberNo.trim(),
            samityCenter: samityCenter.trim(),
            fieldOfficer: fieldOfficer.trim(),
            nidNumber: nidNumber.trim(),
            fatherName: fatherName.trim(),
            motherName: motherName.trim(),
            dateOfBirth: dateOfBirth.trim(),
            nidAddress: nidAddress.trim(),
            nomineeName: nomineeName.trim(),
            nomineeRelation: nomineeRelation.trim(),
            nomineePhone: nomineePhone.trim(),
            nomineeNid: nomineeNid.trim(),
            nomineeAddress: nomineeAddress.trim(),
            nomineePhotoUrl: nomineePhotoUrl.trim(),
            guarantorName: guarantorName.trim(),
            guarantorRelation: guarantorRelation.trim(),
            guarantorPhone: guarantorPhone.trim(),
            guarantorNid: guarantorNid.trim(),
            guarantorOccupation: guarantorOccupation.trim(),
            guarantorAddress: guarantorAddress.trim(),
            guarantorPhotoUrl: guarantorPhotoUrl.trim(),
            photoUrl: photoUrl.trim(),
            installmentFrequency,
            installmentAmount: parseFloat(installmentAmount) || 0,
            savingsBalance: parseFloat(savingsBalance) || 0,
            dpsBalance: parseFloat(dpsBalance) || 0,
            dpsMonthlyAmount: parseFloat(dpsMonthlyAmount) || 0,
            fdrBalance: parseFloat(fdrBalance) || 0,
            fdrProfitRate: parseFloat(fdrProfitRate) || 0,
            fdrMaturityDate: fdrMaturityDate.trim(),
            shareBalance: parseFloat(shareBalance) || 0,
            nextInstallmentDate: nextInstallmentDate.trim(),
          }
        : {}),
      ...(biz.features.isDealer
        ? {
            partyShopName: partyShopName.trim(),
            srName: srName.trim(),
          }
        : {}),
    });
  };

  const handlePhoneChange = (val: string) => {
    const eng = normalizeToEnglishDigits(val);
    const cleaned = eng.replace(/[^0-9]/g, '').slice(0, 11);
    setPhone(cleaned);
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    const target = e.currentTarget;
    setTimeout(() => {
      if (document.activeElement === target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in">
      <div className="bg-white w-full max-w-lg rounded-2xl p-4 sm:p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 my-1 sm:my-auto max-h-[calc(100dvh-1rem)] sm:max-h-[92vh] overflow-y-auto overscroll-contain flex flex-col">
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#00695C] flex items-center justify-center">
              {currentEditCustomer ? <UserCheck className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">
                {currentEditCustomer
                  ? `${biz.terms.customerSingular} তথ্য সংশোধন`
                  : `নতুন ${biz.terms.customerSingular} যোগ করুন`}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                ১১ ডিজিট মোবাইল নম্বর যাচাইকৃত ({biz.shortBadgeBn})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center font-bold text-xs transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="mt-4 space-y-4 pb-36 sm:pb-2 flex-1">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {biz.terms.customerSingular}-এর নাম <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoComplete="off"
              value={name}
              onFocus={handleInputFocus}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: আব্দুর রহিম"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-medium bg-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700">
                ১১ ডিজিটের মোবাইল নম্বর <span className="text-red-500">*</span>
              </label>
              {normPhone && (
                <span
                  className={`text-[11px] font-bold ${
                    normPhone.length === 11 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {normPhone.length}/11 ডিজিট
                </span>
              )}
            </div>

            <div className="relative">
              <input
                type="tel"
                required
                maxLength={11}
                value={phone}
                onFocus={handleInputFocus}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="যেমন: 01711223344"
                className={`w-full pl-9 pr-10 py-2.5 rounded-xl border text-xs sm:text-sm font-bold tracking-wider ${
                  duplicateCustomer
                    ? 'border-red-500 bg-red-50/50 text-red-900 focus:ring-red-500'
                    : isPhoneValid
                    ? 'border-emerald-500 bg-emerald-50/30 text-slate-800 focus:ring-emerald-500'
                    : 'border-slate-200 bg-white text-slate-800 focus:ring-teal-500'
                } focus:outline-none focus:ring-2`}
              />
              <Phone className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <div className="absolute right-3 top-3">
                {duplicateCustomer ? (
                  <AlertCircle className="w-4 h-4 text-red-600" />
                ) : isPhoneValid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : null}
              </div>
            </div>

            {phoneError && (
              <div
                className={`mt-1.5 p-2 rounded-xl text-xs font-semibold flex items-start gap-1.5 ${
                  duplicateCustomer
                    ? 'bg-red-100 text-red-800 border border-red-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{phoneError}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {biz.terms.accountCategoryLabel}
              </label>
              <select
                value={category}
                onFocus={handleInputFocus}
                onChange={(e) => setCategory(e.target.value as CustomerCategory)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-bold bg-white"
              >
                <option value="regular">{biz.terms.accountCategoryOptions.regular}</option>
                <option value="vip">{biz.terms.accountCategoryOptions.vip}</option>
                <option value="retail">{biz.terms.accountCategoryOptions.retail}</option>
                <option value="wholesale">{biz.terms.accountCategoryOptions.wholesale}</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-bold text-slate-700">
                  {biz.terms.creditLimitLabel}
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-bold text-[#00695C] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isUnlimitedLimit}
                    onChange={(e) => setIsUnlimitedLimit(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-[#00695C] focus:ring-teal-500 cursor-pointer"
                  />
                  <span>সীমাহীন</span>
                </label>
              </div>
              {isUnlimitedLimit ? (
                <div className="w-full px-3.5 py-2.5 rounded-xl border border-teal-200 bg-teal-50/70 text-xs sm:text-sm text-[#00695C] font-bold">
                  সীমাহীন (কোনো নির্দিষ্ট সীমা নেই)
                </div>
              ) : (
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={creditLimit}
                  onFocus={handleInputFocus}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder={biz.features.isNgoSomity ? 'যেমন: 50000 (০ = সীমাহীন)' : 'যেমন: 10000 (০ = সীমাহীন)'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-bold bg-white"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {biz.features.isNgoSomity ? 'ঠিকানা / গ্রাম / কেন্দ্র / এলাকা' : 'ঠিকানা / গ্রাম / এলাকা'}
            </label>
            <input
              type="text"
              value={address}
              onFocus={handleInputFocus}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={biz.features.isNgoSomity ? 'যেমন: উত্তর পাড়া, কেন্দ্র-০২' : 'যেমন: উত্তর পাড়া, মাস্টার বাড়ি'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-medium bg-white"
            />
          </div>

          {biz.features.isNgoSomity && (
            <div className="p-3.5 bg-indigo-50/70 rounded-xl border border-indigo-200 space-y-3">
              <p className="text-xs font-extrabold text-indigo-900">সমিতি / এনজিও সদস্য, তহবিল ও কেওয়াইসি তথ্য</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">সদস্য নং / বই নং</label>
                  <input
                    type="text"
                    value={memberNo}
                    onFocus={handleInputFocus}
                    onChange={(e) => setMemberNo(e.target.value)}
                    placeholder="যেমন: ১০১"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">কেন্দ্র / গ্রুপ নাম</label>
                  {isFieldOfficer && officerAssignedCenters.length > 0 ? (
                    <select
                      value={samityCenter}
                      onFocus={handleInputFocus}
                      onChange={(e) => setSamityCenter(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 text-xs sm:text-sm font-bold text-indigo-900 bg-white"
                    >
                      {officerAssignedCenters.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={samityCenter}
                      onFocus={handleInputFocus}
                      onChange={(e) => setSamityCenter(e.target.value)}
                      placeholder="যেমন: কেন্দ্র-০১ / শাপলা দল"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">মাঠকর্মী / অফিসার</label>
                  <input
                    type="text"
                    value={fieldOfficer}
                    readOnly={isFieldOfficer && Boolean(officerName)}
                    onFocus={handleInputFocus}
                    onChange={(e) => setFieldOfficer(e.target.value)}
                    placeholder="যেমন: মো. হাসান"
                    className={`w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-800 ${
                      isFieldOfficer && officerName ? 'bg-slate-100 text-slate-600' : 'bg-white'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">কিস্তির ধরন</label>
                  <select
                    value={installmentFrequency}
                    onChange={(e) => setInstallmentFrequency(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  >
                    <option value="daily">দৈনিক কিস্তি</option>
                    <option value="weekly">সাপ্তাহিক কিস্তি</option>
                    <option value="monthly">মাসিক কিস্তি</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">নিয়মিত কিস্তির পরিমাণ (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={installmentAmount}
                    onFocus={handleInputFocus}
                    onChange={(e) => setInstallmentAmount(e.target.value)}
                    placeholder="যেমন: ৫০০"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">পরবর্তী কিস্তির তারিখ</label>
                  <input
                    type="date"
                    value={nextInstallmentDate}
                    onFocus={handleInputFocus}
                    onChange={(e) => setNextInstallmentDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">সাধারণ সঞ্চয় জের (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={savingsBalance}
                    onFocus={handleInputFocus}
                    onChange={(e) => setSavingsBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-indigo-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">ডিপিএস / মেয়াদী সঞ্চয় জের (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={dpsBalance}
                    onFocus={handleInputFocus}
                    onChange={(e) => setDpsBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-teal-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">নির্ধারিত ডিপিএস জমা (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={dpsMonthlyAmount}
                    onFocus={handleInputFocus}
                    onChange={(e) => setDpsMonthlyAmount(e.target.value)}
                    placeholder="যেমন: ৫০০"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">শেয়ার / জামানত তহবিল (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={shareBalance}
                    onFocus={handleInputFocus}
                    onChange={(e) => setShareBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-emerald-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">এফডিআর / স্থায়ী আমানত (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={fdrBalance}
                    onFocus={handleInputFocus}
                    onChange={(e) => setFdrBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-purple-800 bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">এফডিআর মুনাফা (%)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={fdrProfitRate}
                      onFocus={handleInputFocus}
                      onChange={(e) => setFdrProfitRate(e.target.value)}
                      placeholder="১০"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-purple-800 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">এফডিআর মেয়াদ</label>
                    <input
                      type="date"
                      value={fdrMaturityDate}
                      onFocus={handleInputFocus}
                      onChange={(e) => setFdrMaturityDate(e.target.value)}
                      className="w-full px-2 py-2 rounded-xl border border-slate-200 text-[11px] font-bold text-slate-800 bg-white"
                    />
                  </div>
                </div>
                {/* জাতীয় পরিচয়পত্র (NID) ডকুমেন্ট তথ্য (ছবি নয়, শুধু ডাটা) */}
                <div className="sm:col-span-2 p-3 rounded-xl bg-white border border-indigo-200/80 space-y-2.5">
                  <p className="text-[11px] font-black text-indigo-900">
                    জাতীয় পরিচয়পত্রের (NID) সকল তথ্য (শুধুমাত্র ডাটা সংরক্ষণ — কার্ডের ছবি আপলোড নয়)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">NID নম্বর (১০/১৩/১৭ ডিজিট)</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nidNumber}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNidNumber(normalizeToEnglishDigits(e.target.value))}
                        placeholder="যেমন: 1990123456789"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জন্ম তারিখ (NID অনুযায়ী)</label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        onFocus={handleInputFocus}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">পিতার নাম</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={fatherName}
                        onFocus={handleInputFocus}
                        onChange={(e) => setFatherName(e.target.value)}
                        placeholder="NID অনুযায়ী পিতার নাম"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">মাতার নাম</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={motherName}
                        onFocus={handleInputFocus}
                        onChange={(e) => setMotherName(e.target.value)}
                        placeholder="NID অনুযায়ী মাতার নাম"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">স্থায়ী ঠিকানা (NID অনুযায়ী)</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nidAddress}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNidAddress(e.target.value)}
                        placeholder="গ্রাম/ওয়ার্ড, ডাকঘর, উপজেলা, জেলা"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* নমিনির সকল তথ্য */}
                <div className="sm:col-span-2 p-3 rounded-xl bg-white border border-teal-200/80 space-y-2.5">
                  <p className="text-[11px] font-black text-teal-900">নমিনির সকল তথ্য (Nominee Info)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">নমিনির পূর্ণ নাম</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nomineeName}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNomineeName(e.target.value)}
                        placeholder="যেমন: মোছা. রহিমা বেগম"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">সদস্যের সাথে সম্পর্ক</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nomineeRelation}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNomineeRelation(e.target.value)}
                        placeholder="যেমন: স্ত্রী / স্বামী / পিতা / মাতা"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">নমিনির মোবাইল নং</label>
                      <input
                        type="tel"
                        maxLength={11}
                        autoComplete="off"
                        value={nomineePhone}
                        onFocus={handleInputFocus}
                        onChange={(e) =>
                          setNomineePhone(normalizeToEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 11))
                        }
                        placeholder="যেমন: 017XXXXXXXX"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">নমিনির NID নম্বর</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nomineeNid}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNomineeNid(normalizeToEnglishDigits(e.target.value))}
                        placeholder="নমিনির জাতীয় পরিচয়পত্র নং"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">নমিনির ঠিকানা</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={nomineeAddress}
                        onFocus={handleInputFocus}
                        onChange={(e) => setNomineeAddress(e.target.value)}
                        placeholder="নমিনির বর্তমান/স্থায়ী ঠিকানা"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* জামিনদারের সকল তথ্য */}
                <div className="sm:col-span-2 p-3 rounded-xl bg-white border border-amber-200/80 space-y-2.5">
                  <p className="text-[11px] font-black text-amber-900">জামিনদারের সকল তথ্য (Guarantor Info)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জামিনদারের পূর্ণ নাম</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={guarantorName}
                        onFocus={handleInputFocus}
                        onChange={(e) => setGuarantorName(e.target.value)}
                        placeholder="যেমন: মো. করিম মিয়া"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">সম্পর্ক / পরিচয়</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={guarantorRelation}
                        onFocus={handleInputFocus}
                        onChange={(e) => setGuarantorRelation(e.target.value)}
                        placeholder="যেমন: ভাই / প্রতিবেশী / ব্যবসায়ী"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জামিনদারের মোবাইল নং</label>
                      <input
                        type="tel"
                        maxLength={11}
                        autoComplete="off"
                        value={guarantorPhone}
                        onFocus={handleInputFocus}
                        onChange={(e) =>
                          setGuarantorPhone(normalizeToEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 11))
                        }
                        placeholder="যেমন: 017XXXXXXXX"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জামিনদারের NID নম্বর</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={guarantorNid}
                        onFocus={handleInputFocus}
                        onChange={(e) => setGuarantorNid(normalizeToEnglishDigits(e.target.value))}
                        placeholder="জামিনদারের জাতীয় পরিচয়পত্র নং"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জামিনদারের পেশা</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={guarantorOccupation}
                        onFocus={handleInputFocus}
                        onChange={(e) => setGuarantorOccupation(e.target.value)}
                        placeholder="যেমন: ব্যবসা / চাকরি"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">জামিনদারের ঠিকানা</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={guarantorAddress}
                        onFocus={handleInputFocus}
                        onChange={(e) => setGuarantorAddress(e.target.value)}
                        placeholder="জামিনদারের পূর্ণ ঠিকানা"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* শুধুমাত্র ৩টি প্রোফাইল ছবি: ঋণগ্রহীতা, নমিনি, জামিনদার */}
                <div className="sm:col-span-2 p-3 rounded-xl bg-white border border-indigo-200/80 space-y-2.5">
                  <div>
                    <p className="text-[11px] font-black text-slate-800">
                      প্রোফাইল ছবি (শুধুমাত্র ঋণগ্রহীতা, নমিনি ও জামিনদারের ১টি করে ছবি)
                    </p>
                    <p className="text-[10px] text-slate-500">
                      সুরক্ষার কারণে NID কার্ড বা অন্য কোনো ডকুমেন্টের ছবি আপলোড করা যাবে না।
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* 1. Borrower Photo */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-indigo-200/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-indigo-600" />
                          ঋণগ্রহীতার ছবি
                        </span>
                        {photoUrl && (
                          <button
                            type="button"
                            onClick={() => setPhotoUrl('')}
                            className="text-[10px] text-rose-600 font-bold flex items-center gap-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> মুছুন
                          </button>
                        )}
                      </div>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImagePick(e, 'member_photo')}
                      />
                      <div className="flex items-center gap-2">
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt="ঋণগ্রহীতা"
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => photoInputRef.current?.click()}
                          className="flex-1 py-2 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{photoUrl ? 'পরিবর্তন' : 'ছবি দিন'}</span>
                        </button>
                      </div>
                    </div>

                    {/* 2. Nominee Photo */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-teal-200/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-teal-600" />
                          নমিনির ছবি
                        </span>
                        {nomineePhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setNomineePhotoUrl('')}
                            className="text-[10px] text-rose-600 font-bold flex items-center gap-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> মুছুন
                          </button>
                        )}
                      </div>
                      <input
                        ref={nomineePhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImagePick(e, 'nominee_photo')}
                      />
                      <div className="flex items-center gap-2">
                        {nomineePhotoUrl ? (
                          <img
                            src={nomineePhotoUrl}
                            alt="নমিনি"
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={uploadingNomineePhoto}
                          onClick={() => nomineePhotoInputRef.current?.click()}
                          className="flex-1 py-2 px-2 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {uploadingNomineePhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{nomineePhotoUrl ? 'পরিবর্তন' : 'ছবি দিন'}</span>
                        </button>
                      </div>
                    </div>

                    {/* 3. Guarantor Photo */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-amber-200/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-amber-600" />
                          জামিনদারের ছবি
                        </span>
                        {guarantorPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setGuarantorPhotoUrl('')}
                            className="text-[10px] text-rose-600 font-bold flex items-center gap-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> মুছুন
                          </button>
                        )}
                      </div>
                      <input
                        ref={guarantorPhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImagePick(e, 'guarantor_photo')}
                      />
                      <div className="flex items-center gap-2">
                        {guarantorPhotoUrl ? (
                          <img
                            src={guarantorPhotoUrl}
                            alt="জামিনদার"
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={uploadingGuarantorPhoto}
                          onClick={() => guarantorPhotoInputRef.current?.click()}
                          className="flex-1 py-2 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {uploadingGuarantorPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{guarantorPhotoUrl ? 'পরিবর্তন' : 'ছবি দিন'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                {mediaError && (
                  <p className="sm:col-span-2 text-[11px] font-bold text-rose-700 bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200">
                    {mediaError}
                  </p>
                )}
              </div>
            </div>
          )}

          {biz.features.isDealer && (
            <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-200 space-y-3">
              <p className="text-xs font-extrabold text-purple-900">ডিলার / পার্টি তথ্য</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">দোকান / প্রতিষ্ঠানের নাম</label>
                  <input
                    type="text"
                    value={partyShopName}
                    onFocus={handleInputFocus}
                    onChange={(e) => setPartyShopName(e.target.value)}
                    placeholder="যেমন: বিসমিল্লাহ এন্টারপ্রাইজ"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">এসআর / ডেলিভারি ম্যান</label>
                  <input
                    type="text"
                    value={srName}
                    onFocus={handleInputFocus}
                    onChange={(e) => setSrName(e.target.value)}
                    placeholder="যেমন: কামাল (SR)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {!currentEditCustomer && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {biz.features.isNgoSomity ? 'পূর্বের ঋণ জের (যদি থাকে ৳)' : 'পূর্বের বকেয়া বাকি (যদি থাকে ৳)'}
              </label>
              <input
                type="number"
                min="0"
                value={openingBalance}
                onFocus={handleInputFocus}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-bold bg-white"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">বিশেষ নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={notes}
              onFocus={handleInputFocus}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                biz.features.isNgoSomity
                  ? 'যেমন: প্রতি রবিবার কিস্তি দেবেন / জামিনদারের নাম'
                  : 'যেমন: মাসের ১০ তারিখে পরিশোধ করবেন'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm text-slate-800 font-medium bg-white"
            />
          </div>

          <div className="flex gap-2.5 pt-3 sticky bottom-0 bg-white/95 backdrop-blur-xs py-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={!isFormValid}
              className={`flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold shadow-md transition cursor-pointer ${
                isFormValid
                  ? 'bg-[#00695C] hover:bg-[#004D40] text-white active:scale-95'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {currentEditCustomer ? 'তথ্য আপডেট করুন' : `${biz.terms.customerSingular} সংরক্ষণ করুন`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
