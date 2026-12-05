import React, { useMemo, useState } from 'react';
import {
  Star,
  AlertTriangle,
  Plus,
  Trash2,
  Wand2,
  MapPin,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Upload,
  FileText,
  Image as ImageIcon,
  Save,
  Sparkles,
} from 'lucide-react';
import type {
  AmenityItem,
  CategoryItem,
  CityItem,
  ListingConfiguration,
  ListingFullDetail,
  ListingHighlights,
  ListingStatus,
  ListingTransactionType,
  NearbyPlaceItem,
  PropertyDocumentItem,
  RealtorProfile,
  ResaleRentalPricing,
  ResolvedPlaceLocation,
  StateItem,
  SubLocationItem,
  UnitPlanItem,
} from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';
import { BRAND_ALERT_MESSAGE, detectBrandNames } from '../lib/brandGuard.ts';
import { ResilientImage } from './BrandChrome.tsx';
import { LocationAutocompleteInput } from './LocationAutocompleteInput.tsx';

interface ListingSubmissionWizardProps {
  mode?: 'realtor' | 'admin';
  states?: StateItem[];
  openListingCities: CityItem[];
  subLocations?: SubLocationItem[];
  categories: CategoryItem[];
  amenities: AmenityItem[];
  realtors?: RealtorProfile[];
  initialListing?: ListingFullDetail | null;
  onSubmitted: () => void;
  onCancel?: () => void;
  onSubLocationCreated?: (sub: SubLocationItem) => void;
}

const IMAGE_PRESETS = [
  { label: 'Luxury Apartment Interior', url: '/src/assets/images/listing_sky_apartment_1796357468247.jpg' },
  { label: 'Modern Courtyard Villa', url: '/src/assets/images/listing_courtyard_villa_1796357468350.jpg' },
  { label: 'Boutique Commercial Building', url: '/src/assets/images/listing_commercial_tower_1796357469431.jpg' },
  { label: 'Landscaped Plotted Estate', url: '/src/assets/images/listing_plotted_estate_1796357469542.jpg' },
  { label: 'Architectural Residence Courtyard', url: '/src/assets/images/hero_indian_residence_1796357468619.jpg' },
  { label: 'Contemporary Kitchen & Dining', url: '/src/assets/images/editorial_interior_guide_1796357470937.jpg' },
];

const STEPS = [
  '1. Basic & Location',
  '2. Configurations & Pricing',
  '3. Highlights & Status',
  '4. Amenities (Top 5)',
  '5. Description & SEO',
  '6. Nearby Places',
  '7. Gallery, Plans & Docs',
  '8. Review & Save',
];

const ALL_STATUSES: ListingStatus[] = [
  'Pending Review',
  'Draft',
  'Submitted',
  'Under Review',
  'Approved',
  'Published',
  'Changes Requested',
  'Rejected',
  'Suspended',
];

const DOC_TYPES: PropertyDocumentItem['docType'][] = [
  'Brochure',
  'Floor Plan PDF',
  'Cost Sheet',
  'RERA Document',
  'Approval / NOC',
  'Other',
];

const NEARBY_CATEGORIES: NearbyPlaceItem['category'][] = [
  'Schools',
  'Colleges',
  'Hospitals',
  'Metro Stations',
  'Railway Stations',
  'Bus Stops',
  'Shopping Malls',
  'Markets',
  'Highways',
  'Banks',
  'Temples',
  'Restaurants',
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 1_800_000) {
      reject(new Error('File size must be under 1.8 MB for direct upload, or paste a hosted HTTPS URL.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function ListingSubmissionWizard({
  mode = 'realtor',
  states = [],
  openListingCities,
  subLocations = [],
  categories,
  amenities,
  realtors = [],
  initialListing,
  onSubmitted,
  onCancel,
  onSubLocationCreated,
}: ListingSubmissionWizardProps) {
  const isAdminMode = mode === 'admin';
  const isEditMode = Boolean(initialListing);
  const [step, setStep] = useState(1);

  // Local sub-locations list so Admin quick-adds are immediately selectable
  const [localSubLocations, setLocalSubLocations] = useState<SubLocationItem[]>(subLocations);
  const mergedSubLocations = useMemo(() => {
    const map = new Map<string, SubLocationItem>();
    for (const s of subLocations) map.set(s.id, s);
    for (const s of localSubLocations) map.set(s.id, s);
    return Array.from(map.values());
  }, [subLocations, localSubLocations]);

  // Derive initial State -> City -> Sub-location cleanly
  const initialCityObj =
    openListingCities.find((c) => c.id === initialListing?.cityId) || openListingCities[0];
  const initialStateId =
    initialListing?.stateId || initialCityObj?.stateId || states[0]?.id || '';

  // Step 1: Basic Info, Location Hierarchy, Private Admin & MahaRERA
  const [title, setTitle] = useState(initialListing?.title || '');
  const [stateId, setStateId] = useState(initialStateId);
  const [cityId, setCityId] = useState(initialListing?.cityId || initialCityObj?.id || '');
  const [subLocationId, setSubLocationId] = useState(initialListing?.subLocationId || '');
  const [area, setArea] = useState(initialListing?.area || initialListing?.subLocationName || '');
  const [postalCode, setPostalCode] = useState(
    initialListing?.postalCode || initialListing?.privateAdminData?.postalCode || ''
  );
  const [categoryId, setCategoryId] = useState(
    initialListing?.categoryId || categories[1]?.id || categories[0]?.id || ''
  );
  const [propertyType, setPropertyType] = useState(initialListing?.propertyType || 'Residential');
  const [listingType, setListingType] = useState<ListingTransactionType>(
    initialListing?.listingType || 'Primary'
  );
  const [sellingPriceInr, setSellingPriceInr] = useState<string>(
    initialListing?.resaleRentalPricing?.sellingPriceInr
      ? String(initialListing.resaleRentalPricing.sellingPriceInr)
      : ''
  );
  const [monthlyRentInr, setMonthlyRentInr] = useState<string>(
    initialListing?.resaleRentalPricing?.monthlyRentInr
      ? String(initialListing.resaleRentalPricing.monthlyRentInr)
      : ''
  );
  const [securityDepositInr, setSecurityDepositInr] = useState<string>(
    initialListing?.resaleRentalPricing?.securityDepositInr
      ? String(initialListing.resaleRentalPricing.securityDepositInr)
      : ''
  );
  const [maintenanceChargesInr, setMaintenanceChargesInr] = useState<string>(
    initialListing?.resaleRentalPricing?.maintenanceChargesInr
      ? String(initialListing.resaleRentalPricing.maintenanceChargesInr)
      : ''
  );
  const [furnishingStatus, setFurnishingStatus] = useState<string>(
    initialListing?.resaleRentalPricing?.furnishingStatus || ''
  );
  const [availableFrom, setAvailableFrom] = useState<string>(
    initialListing?.resaleRentalPricing?.availableFrom || ''
  );
  const [ownershipType, setOwnershipType] = useState<string>(
    initialListing?.resaleRentalPricing?.ownershipType || ''
  );
  const [propertyAddress, setPropertyAddress] = useState(
    initialListing?.privateAdminData?.propertyAddress || ''
  );
  const [locationSearchInput, setLocationSearchInput] = useState(
    initialListing?.privateAdminData?.propertyAddress || initialListing?.area || ''
  );
  const [latitude, setLatitude] = useState<string>(
    initialListing?.privateAdminData?.latitude !== undefined
      ? String(initialListing.privateAdminData.latitude)
      : initialListing?.privateAdminData?.mapCoordinates?.split(',')[0]?.trim() || ''
  );
  const [longitude, setLongitude] = useState<string>(
    initialListing?.privateAdminData?.longitude !== undefined
      ? String(initialListing.privateAdminData.longitude)
      : initialListing?.privateAdminData?.mapCoordinates?.split(',')[1]?.trim() || ''
  );
  const [placeId, setPlaceId] = useState<string>(initialListing?.privateAdminData?.placeId || '');
  const [cityMatchNote, setCityMatchNote] = useState<string | null>(null);
  const [unlistedLocalityHint, setUnlistedLocalityHint] = useState<string | null>(null);
  const [addingQuickSubLoc, setAddingQuickSubLoc] = useState(false);

  const [originalDeveloperName, setOriginalDeveloperName] = useState(
    initialListing?.privateAdminData?.originalDeveloperName || ''
  );
  const [originalProjectName, setOriginalProjectName] = useState(
    initialListing?.privateAdminData?.originalProjectName || ''
  );
  const [reraNumbersText, setReraNumbersText] = useState(
    (initialListing?.privateAdminData?.reraNumbers || []).join(', ')
  );
  const [reraVerificationStatus, setReraVerificationStatus] = useState(
    initialListing?.privateAdminData?.reraVerificationStatus || ''
  );
  const [listingStatus, setListingStatus] = useState<ListingStatus>(
    initialListing?.status || 'Pending Review'
  );
  const [featured, setFeatured] = useState<boolean>(Boolean(initialListing?.featured));
  const [assignedRealtorId, setAssignedRealtorId] = useState<string>(
    initialListing?.privateAdminData?.assignedRealtorId || realtors[0]?.id || ''
  );
  const [sourceUrl, setSourceUrl] = useState(initialListing?.privateAdminData?.sourceUrl || '');
  const [sourceType, setSourceType] = useState<
    'Official Developer Website' | 'Project Website' | 'Secondary Channel Partner Reference'
  >(initialListing?.privateAdminData?.sourceType || 'Official Developer Website');
  const [officialContact, setOfficialContact] = useState(
    initialListing?.privateAdminData?.officialContact || ''
  );
  const [adminNotes, setAdminNotes] = useState(initialListing?.privateAdminData?.adminNotes || '');

  // Step 2: Configurations & Pricing
  const [configurations, setConfigurations] = useState<ListingConfiguration[]>(
    initialListing?.configurations?.length
      ? initialListing.configurations.map((c) => ({ ...c }))
      : [
          {
            id: 'cfg-init-1',
            configuration: '3 BHK',
            carpetArea: '1,120 Sq. Ft.',
            builtUpArea: '',
            startingPrice: 135,
            maxPrice: 155,
            unitAvailability: 'Available',
            bookingAmount: '₹2,50,000',
            priceNote: '',
          },
        ]
  );

  // Step 3: Property Highlights & Construction
  const [highlights, setHighlights] = useState<ListingHighlights>(
    initialListing?.highlights
      ? { ...initialListing.highlights }
      : {
          bedrooms: '3 Bedrooms',
          bathrooms: '3 Bathrooms',
          balconies: '2 Deck Balconies',
          possessionDate: 'December 2027',
          loanEligibilityPercentage: 85,
          floorInformation: '18-Storey Tower · 4 Units per Floor',
          parkingAvailability: '2 Covered Car Parks',
          constructionStatus: 'Under Construction',
          totalTowersAndFloors: '',
          landParcel: '',
        }
  );

  // Step 4: Amenities & Top 5 Star-Marking
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    initialListing?.allAmenities?.length
      ? [...initialListing.allAmenities]
      : initialListing?.featuredAmenities?.length
      ? [...initialListing.featuredAmenities]
      : ['Swimming Pool', 'Gymnasium', 'Clubhouse', 'Garden', 'Security', 'Power Backup', 'EV Charging']
  );
  const [featuredAmenities, setFeaturedAmenities] = useState<string[]>(
    initialListing?.featuredAmenities?.length
      ? initialListing.featuredAmenities.slice(0, 5)
      : ['Swimming Pool', 'Clubhouse', 'Garden', 'EV Charging', 'Security']
  );
  const [customAmenityInput, setCustomAmenityInput] = useState('');

  // Step 5: Description & SEO Metadata
  const [description, setDescription] = useState(initialListing?.description || '');
  const [seoTitle, setSeoTitle] = useState(initialListing?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(initialListing?.seoDescription || '');
  const [brandPopup, setBrandPopup] = useState<{ matches: string[]; fields: string[] } | null>(null);

  // Step 6: Nearby Places
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceItem[]>(
    initialListing?.nearbyPlaces?.length ? initialListing.nearbyPlaces.map((n) => ({ ...n })) : []
  );
  const [placesProviderNote, setPlacesProviderNote] = useState<string | null>(null);
  const [newNearbyCategory, setNewNearbyCategory] = useState<NearbyPlaceItem['category']>('Highways');
  const [newNearbyLabel, setNewNearbyLabel] = useState('');
  const [newNearbyDist, setNewNearbyDist] = useState('');

  // Step 7: Media, Floor Plans, Property Documents & Video
  const [mainImage, setMainImage] = useState(initialListing?.mainImage || IMAGE_PRESETS[0].url);
  const [galleryImages, setGalleryImages] = useState<string[]>(
    initialListing?.galleryImages?.length
      ? [...initialListing.galleryImages]
      : [initialListing?.mainImage || IMAGE_PRESETS[0].url, IMAGE_PRESETS[4].url]
  );
  const [newGalleryUrl, setNewGalleryUrl] = useState('');

  const [floorPlanImages, setFloorPlanImages] = useState<string[]>(
    initialListing?.unitPlans?.length
      ? initialListing.unitPlans.map((u) => u.imageUrl)
      : initialListing?.floorPlanImages?.length
      ? [...initialListing.floorPlanImages]
      : []
  );
  const [floorPlanConfigs, setFloorPlanConfigs] = useState<string[]>(
    initialListing?.unitPlans?.length
      ? initialListing.unitPlans.map((u) => u.configuration)
      : initialListing?.floorPlanImages?.length
      ? initialListing.floorPlanImages.map((_, i) => `Unit Plan ${i + 1}`)
      : []
  );
  const [newFloorPlanUrl, setNewFloorPlanUrl] = useState('');
  const [newFloorPlanConfig, setNewFloorPlanConfig] = useState('');

  const [propertyDocuments, setPropertyDocuments] = useState<PropertyDocumentItem[]>(
    initialListing?.propertyDocuments?.length ? initialListing.propertyDocuments.map((d) => ({ ...d })) : []
  );
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocType, setNewDocType] = useState<PropertyDocumentItem['docType']>('Brochure');
  const [newDocUrl, setNewDocUrl] = useState('');

  const [videoUrl, setVideoUrl] = useState(initialListing?.videoUrl || '');
  const [videoPlatform, setVideoPlatform] = useState<'YouTube' | 'Vimeo' | 'Direct Video URL'>(
    initialListing?.videoPlatform || 'YouTube'
  );
  const [videoThumbnail, setVideoThumbnail] = useState(initialListing?.videoThumbnail || '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Cascading Location Filters: State -> City -> Sub-location
  const availableStates = useMemo(() => {
    if (states.length > 0) return states;
    const seen = new Map<string, StateItem>();
    for (const c of openListingCities) {
      if (!seen.has(c.stateId)) {
        seen.set(c.stateId, { id: c.stateId, name: c.stateName, code: c.stateName.slice(0, 2).toUpperCase(), active: true });
      }
    }
    return Array.from(seen.values());
  }, [states, openListingCities]);

  const citiesForSelectedState = useMemo(() => {
    if (!stateId) return openListingCities;
    const filtered = openListingCities.filter((c) => c.stateId === stateId);
    return filtered.length > 0 ? filtered : openListingCities;
  }, [openListingCities, stateId]);

  const subLocationsForSelectedCity = useMemo(() => {
    if (!cityId) return [];
    return mergedSubLocations
      .filter((sl) => sl.cityId === cityId && (isAdminMode || (sl.active && sl.openForListingSubmission)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mergedSubLocations, cityId, isAdminMode]);

  const selectedCity = openListingCities.find((c) => c.id === cityId);
  const selectedSubLocation = mergedSubLocations.find((sl) => sl.id === subLocationId);
  const selectedCategory = categories.find((c) => c.id === categoryId);

  const mapCoordinates =
    latitude.trim() && longitude.trim() ? `${latitude.trim()}, ${longitude.trim()}` : '';

  const handleStateChange = (nextStateId: string) => {
    setStateId(nextStateId);
    const nextCities = openListingCities.filter((c) => c.stateId === nextStateId);
    const firstCity = nextCities[0];
    setCityId(firstCity?.id || '');
    setSubLocationId('');
    setUnlistedLocalityHint(null);
  };

  const handleCityChange = (nextCityId: string) => {
    setCityId(nextCityId);
    const matchedCity = openListingCities.find((c) => c.id === nextCityId);
    if (matchedCity && matchedCity.stateId !== stateId) {
      setStateId(matchedCity.stateId);
    }
    setSubLocationId('');
    setUnlistedLocalityHint(null);
  };

  const handleSubLocationChange = (nextSubId: string) => {
    setSubLocationId(nextSubId);
    const sub = mergedSubLocations.find((s) => s.id === nextSubId);
    if (sub) {
      setArea(sub.name);
      if (sub.pinCode && !postalCode) setPostalCode(sub.pinCode);
      setUnlistedLocalityHint(null);
    }
  };

  const handlePlaceSelected = (place: ResolvedPlaceLocation) => {
    setLocationSearchInput(place.fullAddress || place.shortAddress);
    if (place.locality) setArea(place.locality);
    if (place.fullAddress) setPropertyAddress(place.fullAddress);
    if (place.postalCode) setPostalCode(place.postalCode);
    if (Number.isFinite(place.latitude)) setLatitude(String(place.latitude));
    if (Number.isFinite(place.longitude)) setLongitude(String(place.longitude));
    setPlaceId(place.placeId);
    setUnlistedLocalityHint(null);

    let matchedCityObj: CityItem | undefined;
    if (place.city || place.fullAddress) {
      const target = (place.city || '').toLowerCase();
      const addrLower = (place.fullAddress || '').toLowerCase();
      matchedCityObj = openListingCities.find(
        (c) =>
          (target && (c.name.toLowerCase() === target || target.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(target))) ||
          addrLower.includes(c.name.toLowerCase())
      );
      if (matchedCityObj) {
        setStateId(matchedCityObj.stateId);
        setCityId(matchedCityObj.id);
        setCityMatchNote(`Matched city: ${matchedCityObj.name} (${matchedCityObj.stateName})`);
      } else if (place.city) {
        setCityMatchNote(
          `Detected "${place.city}". Select the nearest approved city below or add it in Cities & States.`
        );
      }
    }

    const activeCityId = matchedCityObj?.id || cityId;
    if (activeCityId && (place.locality || place.fullAddress)) {
      const locLower = (place.locality || '').toLowerCase();
      const addrLower = (place.fullAddress || '').toLowerCase();
      const citySubs = mergedSubLocations
        .filter((sl) => sl.cityId === activeCityId)
        .sort((a, b) => b.name.length - a.name.length);
      const matchedSub = citySubs.find(
        (sl) =>
          (locLower && (sl.name.toLowerCase() === locLower || locLower.includes(sl.name.toLowerCase()))) ||
          addrLower.includes(sl.name.toLowerCase())
      );
      if (matchedSub) {
        setSubLocationId(matchedSub.id);
        setCityMatchNote(
          `Matched location: ${matchedSub.name}, ${matchedSub.cityName} (${matchedSub.stateName})`
        );
      } else {
        setSubLocationId('');
        if (place.locality) {
          setUnlistedLocalityHint(place.locality);
        }
      }
    }
  };

  const handleQuickAddSubLocation = async () => {
    if (!unlistedLocalityHint || !cityId || !selectedCity) return;
    setAddingQuickSubLoc(true);
    setError(null);
    try {
      const res = await apiRequest<{ ok: boolean; subLocation: SubLocationItem }>('/api/admin/sub-locations', {
        method: 'POST',
        body: {
          name: unlistedLocalityHint,
          stateId: selectedCity.stateId,
          cityId: selectedCity.id,
          pinCode: postalCode || undefined,
          openForListingSubmission: true,
          active: true,
        },
      });
      setLocalSubLocations((prev) => [...prev, res.subLocation]);
      setSubLocationId(res.subLocation.id);
      setArea(res.subLocation.name);
      setUnlistedLocalityHint(null);
      setCityMatchNote(`Added & linked sub-location "${res.subLocation.name}" under ${selectedCity.name}.`);
      onSubLocationCreated?.(res.subLocation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add sub-location.');
    } finally {
      setAddingQuickSubLoc(false);
    }
  };

  const runBrandScan = () => {
    const res = detectBrandNames(
      {
        'Listing Title': title,
        'Project Description': description,
        Amenities: selectedAmenities.join(' '),
        Highlights: JSON.stringify(highlights),
        'SEO Title': seoTitle,
        'SEO Description': seoDescription,
        'Video URL': videoUrl,
      },
      [originalDeveloperName, originalProjectName]
    );
    if (res.detected && !isAdminMode) {
      setBrandPopup({ matches: res.matches, fields: res.fields });
    }
    return res;
  };

  // Combine master amenities + any existing custom/imported amenities so none are lost during Edit
  const combinedAmenityNames = useMemo(() => {
    const set = new Set<string>(amenities.map((a) => a.name));
    for (const name of selectedAmenities) set.add(name);
    for (const name of featuredAmenities) set.add(name);
    return Array.from(set);
  }, [amenities, selectedAmenities, featuredAmenities]);

  const handleToggleAmenity = (name: string) => {
    if (selectedAmenities.includes(name)) {
      setSelectedAmenities((prev) => prev.filter((a) => a !== name));
      setFeaturedAmenities((prev) => prev.filter((a) => a !== name));
    } else {
      setSelectedAmenities((prev) => [...prev, name]);
    }
  };

  const handleToggleStar = (name: string) => {
    if (!selectedAmenities.includes(name)) {
      setSelectedAmenities((prev) => [...prev, name]);
    }
    if (featuredAmenities.includes(name)) {
      setFeaturedAmenities((prev) => prev.filter((a) => a !== name));
    } else {
      if (featuredAmenities.length >= 5) {
        setError('Maximum five amenities can be star-marked as Top Features. Unstar one first.');
        return;
      }
      setError(null);
      setFeaturedAmenities((prev) => [...prev, name]);
    }
  };

  const handleAddCustomAmenity = () => {
    const clean = customAmenityInput.trim();
    if (!clean) return;
    if (!selectedAmenities.includes(clean)) {
      setSelectedAmenities((prev) => [...prev, clean]);
    }
    setCustomAmenityInput('');
  };

  const handleAutoDescription = async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await apiRequest<{ description: string }>('/api/realtor/tools/generate-description', {
        method: 'POST',
        body: {
          title: title || 'Curated Residence',
          cityName: selectedCity?.name || 'India',
          area: area || selectedSubLocation?.name || '',
          categoryName: selectedCategory?.name || 'Property',
          configurations,
          highlights,
          featuredAmenities,
        },
      });
      setDescription(resp.description);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate description.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoNearby = async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await apiRequest<{ nearbyPlaces: NearbyPlaceItem[]; providerMode: string }>(
        '/api/realtor/tools/generate-nearby',
        {
          method: 'POST',
          body: {
            cityName: selectedCity?.name || 'Pune',
            area: area || selectedSubLocation?.name || '',
            mapCoordinates,
            latitude: latitude ? Number(latitude) : undefined,
            longitude: longitude ? Number(longitude) : undefined,
          },
        }
      );
      setNearbyPlaces(resp.nearbyPlaces);
      setPlacesProviderNote(resp.providerMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate nearby places.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNearby = () => {
    if (!newNearbyLabel.trim() || !newNearbyDist.trim()) return;
    setNearbyPlaces((prev) => [
      ...prev,
      {
        id: `np-${Date.now()}`,
        category: newNearbyCategory,
        genericLabel: newNearbyLabel.trim(),
        distanceText: newNearbyDist.trim(),
      },
    ]);
    setNewNearbyLabel('');
    setNewNearbyDist('');
  };

  const handleFileUploadToTarget = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string, fileName: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      onLoaded(dataUrl, file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    }
  };

  const handleSubmitListing = async (submitForApproval: boolean, acknowledgeBrandReview = false) => {
    setError(null);
    if (!title.trim() || title.trim().length < 8) {
      setError('Please provide a descriptive brand-neutral listing title (at least 8 characters).');
      setStep(1);
      return;
    }
    if (!cityId) {
      setError('Please select a city for this property.');
      setStep(1);
      return;
    }
    if (!categoryId) {
      setError('Please select a property category.');
      setStep(1);
      return;
    }

    if (!isAdminMode) {
      const scan = runBrandScan();
      if (scan.detected && submitForApproval && !acknowledgeBrandReview) {
        return;
      }
    }

    if (submitForApproval && listingType === 'Rental') {
      const rentVal = Number(monthlyRentInr);
      if (!Number.isFinite(rentVal) || rentVal <= 0) {
        setError('Please enter a valid Monthly Rent (INR) for Rental listings.');
        setStep(1);
        return;
      }
    }
    if (submitForApproval && listingType === 'Resale') {
      const sellVal = Number(sellingPriceInr);
      const hasConfigPrice = configurations.some((c) => Number(c.startingPrice) > 0);
      if ((!Number.isFinite(sellVal) || sellVal <= 0) && !hasConfigPrice) {
        setError('Please enter a valid Selling Price (INR) for Resale listings.');
        setStep(1);
        return;
      }
    }

    const parsedReraNumbers = reraNumbersText
      .split(/[\n,]+/)
      .map((r) => r.trim())
      .filter(Boolean);

    const normalizedGallery = galleryImages.filter((u) => u.trim().length > 0);
    if (mainImage.trim() && !normalizedGallery.includes(mainImage.trim())) {
      normalizedGallery.unshift(mainImage.trim());
    }

    const cleanedFloorPlans = floorPlanImages
      .map((u, idx) => ({
        url: u.trim(),
        config: (floorPlanConfigs[idx] || '').trim() || `Unit Plan ${idx + 1}`,
      }))
      .filter((item) => item.url.length > 0);

    const unitPlansPayload: UnitPlanItem[] = cleanedFloorPlans.map((item, idx) => ({
      id: `up-${idx + 1}`,
      configuration: item.config,
      imageUrl: item.url,
    }));

    const resaleRentalPricingPayload: ResaleRentalPricing | undefined =
      listingType === 'Resale' || listingType === 'Rental'
        ? {
            ...(sellingPriceInr.trim() ? { sellingPriceInr: Number(sellingPriceInr) } : {}),
            ...(monthlyRentInr.trim() ? { monthlyRentInr: Number(monthlyRentInr) } : {}),
            ...(securityDepositInr.trim() ? { securityDepositInr: Number(securityDepositInr) } : {}),
            ...(maintenanceChargesInr.trim() ? { maintenanceChargesInr: Number(maintenanceChargesInr) } : {}),
            ...(furnishingStatus
              ? { furnishingStatus: furnishingStatus as ResaleRentalPricing['furnishingStatus'] }
              : {}),
            ...(availableFrom.trim() ? { availableFrom: availableFrom.trim() } : {}),
            ...(ownershipType.trim() ? { ownershipType: ownershipType.trim() } : {}),
          }
        : undefined;

    const payload: Record<string, unknown> = {
      title: title.trim(),
      stateId: stateId || selectedCity?.stateId,
      cityId,
      subLocationId: subLocationId || '',
      area: area.trim() || selectedSubLocation?.name || '',
      locality: area.trim() || selectedSubLocation?.name || '',
      postalCode: postalCode.trim(),
      categoryId,
      propertyType: propertyType.trim(),
      listingType,
      resaleRentalPricing: resaleRentalPricingPayload,
      propertyAddress: propertyAddress.trim(),
      mapCoordinates,
      latitude: latitude !== '' ? Number(latitude) : undefined,
      longitude: longitude !== '' ? Number(longitude) : undefined,
      placeId: placeId || undefined,
      originalDeveloperName: originalDeveloperName.trim(),
      originalProjectName: originalProjectName.trim(),
      configurations,
      highlights,
      allAmenities: selectedAmenities,
      featuredAmenities: featuredAmenities.slice(0, 5),
      description: description.trim(),
      seoTitle: seoTitle.trim(),
      seoDescription: seoDescription.trim(),
      nearbyPlaces,
      mainImage: mainImage.trim(),
      galleryImages: normalizedGallery,
      floorPlanImages: cleanedFloorPlans.map((i) => i.url),
      unitPlans: unitPlansPayload,
      propertyDocuments,
      videoUrl: videoUrl.trim(),
      videoPlatform,
      videoThumbnail: videoThumbnail.trim(),
    };

    if (isAdminMode) {
      payload.status = listingStatus;
      payload.featured = featured;
      payload.assignedRealtorId = assignedRealtorId || undefined;
      payload.reraNumbers = parsedReraNumbers;
      payload.reraVerificationStatus = reraVerificationStatus.trim();
      payload.sourceUrl = sourceUrl.trim();
      payload.sourceType = sourceType;
      payload.officialContact = officialContact.trim();
      payload.adminNotes = adminNotes.trim();
    } else {
      payload.submitForApproval = submitForApproval;
      payload.acknowledgeBrandReview = acknowledgeBrandReview;
      if (parsedReraNumbers.length > 0) {
        payload.reraNumbers = parsedReraNumbers;
      }
      if (reraVerificationStatus.trim()) {
        payload.reraVerificationStatus = reraVerificationStatus.trim();
      }
    }

    setBusy(true);
    try {
      let endpoint = '/api/realtor/listings';
      let method: 'POST' | 'PUT' | 'PATCH' = 'POST';

      if (isAdminMode) {
        endpoint = isEditMode && initialListing ? `/api/admin/listings/${initialListing.id}` : '/api/admin/listings';
        method = isEditMode ? 'PATCH' : 'POST';
      } else {
        endpoint = isEditMode && initialListing ? `/api/realtor/listings/${initialListing.id}` : '/api/realtor/listings';
        method = isEditMode ? 'PUT' : 'POST';
      }

      await apiRequest(endpoint, { method, body: payload });
      setBrandPopup(null);
      setSuccessMsg(
        isAdminMode
          ? isEditMode
            ? 'All property changes saved successfully!'
            : 'New property listing created successfully!'
          : isEditMode
          ? submitForApproval
            ? 'Listing updated and resubmitted for Admin Approval!'
            : 'Listing changes saved as Draft.'
          : submitForApproval
          ? 'Listing submitted for Admin Approval! It will publish once reviewed.'
          : 'Listing saved as Draft.'
      );
      setTimeout(() => {
        onSubmitted();
      }, 650);
    } catch (err) {
      const typed = err as Error & { brandAlert?: boolean; matches?: string[]; fields?: string[] };
      if (typed.brandAlert) {
        setBrandPopup({ matches: typed.matches || [], fields: typed.fields || [] });
      } else {
        setError(typed.message || 'Failed to save listing.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Brand-Name Detection Alert Modal (Realtor Mode) */}
      {brandPopup && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#D99A37] max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-[#D99A37] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-[#263B59]">Brand-Neutral Guard Alert</h3>
                <p className="text-xs text-[#252B33] mt-1.5 leading-relaxed">{BRAND_ALERT_MESSAGE}</p>
              </div>
            </div>
            <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-3 text-xs space-y-1">
              <p className="font-medium text-[#263B59]">Detected in: {brandPopup.fields.join(', ')}</p>
              <p className="text-[#78818C]">Flagged terms: {brandPopup.matches.join(', ')}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBrandPopup(null)}
                className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
              >
                Edit Listing Content
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitListing(true, true)}
                className="px-4 py-2 border border-[#E8EBEF] text-xs text-[#78818C] hover:text-[#263B59]"
              >
                Submit for Admin Review Override
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Mode & Quick Save Bar */}
      <div className="border border-[#E8EBEF] bg-white p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-xs text-[#78818C]">
            <strong className="text-[#263B59]">
              {isEditMode ? 'Edit Property Listing (Full Form)' : 'Add New Property Listing'}
            </strong>
            {initialListing && <span className="ml-2 font-mono text-[11px]">ID: {initialListing.id}</span>}
          </div>
          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-1.5 border border-[#E8EBEF] text-xs text-[#252B33] hover:bg-[#F7F8FA]"
              >
                Cancel
              </button>
            )}
            {(isEditMode || isAdminMode) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitListing(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#26845B] hover:bg-[#1f6e4b] text-white text-xs font-medium disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Saving...' : isEditMode ? 'Save Changes' : 'Create Property'}
              </button>
            )}
          </div>
        </div>

        {/* 8-Step Horizontal Stepper */}
        <div className="overflow-x-auto border-t border-[#E8EBEF] pt-2.5">
          <div className="flex items-center gap-1.5 min-w-max">
            {STEPS.map((label, idx) => {
              const num = idx + 1;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(num)}
                  className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    step === num
                      ? 'bg-[#263B59] text-white'
                      : step > num
                      ? 'bg-[#F7F8FA] text-[#26845B]'
                      : 'text-[#78818C] hover:text-[#263B59]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>
      )}
      {successMsg && (
        <div className="border border-[#26845B]/30 bg-[#26845B]/5 px-4 py-3 text-xs text-[#26845B] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      <div className="border border-[#E8EBEF] bg-white p-6 md:p-8 space-y-6">
        {/* STEP 1: BASIC INFO, 3-LEVEL LOCATION HIERARCHY & PRIVATE VERIFICATION */}
        {step === 1 && (
          <div className="space-y-5">
            <h3 className="text-lg font-semibold text-[#263B59]">
              Step 1: Basic Information, Location Hierarchy &amp; Verification
            </h3>

            {!isAdminMode && initialListing?.status === 'Published' && (
              <div className="border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <strong>Live Listing Re-Review Policy:</strong> Modifying important property details (title, pricing, location,
                carpet area, media, or documents) on a Live listing automatically returns it to <strong>Pending Review</strong>{' '}
                for Admin verification before going Live again.
              </div>
            )}

            {/* Listing Transaction Type (Primary / Resale / Rental) */}
            <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(['Primary', 'Resale', 'Rental'] as ListingTransactionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setListingType(t)}
                    className={`px-4 py-2.5 text-left border transition-colors ${
                      listingType === t
                        ? 'border-[#263B59] bg-[#263B59] text-white'
                        : 'border-[#E8EBEF] bg-white text-[#252B33] hover:border-[#263B59]'
                    }`}
                  >
                    <p className="text-xs font-semibold">
                      {t === 'Primary' ? 'Primary / New Project' : t === 'Resale' ? 'Resale Property' : 'Rental Property'}
                    </p>
                    <p className={`text-[11px] mt-0.5 ${listingType === t ? 'text-white/80' : 'text-[#78818C]'}`}>
                      {t === 'Primary'
                        ? 'New launch or under-construction project'
                        : t === 'Resale'
                        ? 'Requires Admin approval · counts toward 50-listing quota'
                        : 'Monthly rent, deposit & maintenance · Admin approval required'}
                    </p>
                  </button>
                ))}
              </div>

              {(listingType === 'Resale' || listingType === 'Rental') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#E8EBEF]">
                  {listingType === 'Resale' ? (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Selling Price (INR) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={sellingPriceInr}
                          onChange={(e) => setSellingPriceInr(e.target.value)}
                          placeholder="e.g. 9500000"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Ownership Type
                        </label>
                        <input
                          type="text"
                          value={ownershipType}
                          onChange={(e) => setOwnershipType(e.target.value)}
                          placeholder="Freehold / Co-op Society"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Monthly Rent (INR) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={monthlyRentInr}
                          onChange={(e) => setMonthlyRentInr(e.target.value)}
                          placeholder="e.g. 32000"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Security Deposit (INR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={securityDepositInr}
                          onChange={(e) => setSecurityDepositInr(e.target.value)}
                          placeholder="e.g. 100000"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">
                      Maintenance Charges (INR / mo)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={maintenanceChargesInr}
                      onChange={(e) => setMaintenanceChargesInr(e.target.value)}
                      placeholder="e.g. 3500"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">Furnishing Status</label>
                    <select
                      value={furnishingStatus}
                      onChange={(e) => setFurnishingStatus(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                    >
                      <option value="">Select Furnishing</option>
                      <option value="Unfurnished">Unfurnished</option>
                      <option value="Semi-Furnished">Semi-Furnished</option>
                      <option value="Fully Furnished">Fully Furnished</option>
                    </select>
                  </div>
                  {listingType === 'Rental' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#252B33] mb-1">Available From</label>
                      <input
                        type="text"
                        value={availableFrom}
                        onChange={(e) => setAvailableFrom(e.target.value)}
                        placeholder="e.g. Immediate / 1st May 2026"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#252B33] mb-1">
                Brand-Neutral Listing Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={runBrandScan}
                placeholder="e.g. Sunlit 3 BHK Park-Facing Residences in West Corridor"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
              />
              <p className="text-[11px] text-[#78818C] mt-1">
                Avoid developer names or original project titles in public fields—BrokersAdda.in enforces brand-neutral listings.
              </p>
            </div>

            {/* Google Places Autocomplete (India) */}
            <div className="border border-[#C8A96B]/40 bg-[#F7F8FA] p-4 space-y-3">
              <LocationAutocompleteInput
                label="Search Property Location in India (Google Places Autocomplete)"
                value={locationSearchInput}
                onChange={setLocationSearchInput}
                onSelectPlace={handlePlaceSelected}
                placeholder="Type city, locality, area, 6-digit PIN code or street address..."
                helperText="Selecting a suggestion automatically fills State, City, Sub-location, Locality, PIN Code, Full Address, Latitude & Longitude."
              />
              {cityMatchNote && (
                <p className="text-[11px] text-[#263B59] bg-white border border-[#E8EBEF] px-3 py-1.5">
                  {cityMatchNote}
                </p>
              )}
              {unlistedLocalityHint && selectedCity && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900">
                  <span>
                    Locality <strong>&ldquo;{unlistedLocalityHint}&rdquo;</strong> is not yet in the {selectedCity.name} sub-location master.
                  </span>
                  {isAdminMode && (
                    <button
                      type="button"
                      disabled={addingQuickSubLoc}
                      onClick={() => void handleQuickAddSubLocation()}
                      className="px-3 py-1 bg-[#263B59] text-white text-[11px] font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                    >
                      {addingQuickSubLoc ? 'Adding...' : `+ Add "${unlistedLocalityHint}" to Sub-location Master`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 3-Level Cascading Location Hierarchy: State -> City -> Sub-location */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">1. State *</label>
                <select
                  value={stateId}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF]"
                >
                  <option value="">Select State</option>
                  {availableStates.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">2. City *</label>
                <select
                  value={cityId}
                  onChange={(e) => handleCityChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF]"
                >
                  <option value="">Select City</option>
                  {citiesForSelectedState.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.stateName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  3. Sub-location / Locality
                </label>
                <select
                  value={subLocationId}
                  onChange={(e) => handleSubLocationChange(e.target.value)}
                  disabled={!cityId}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF] disabled:bg-[#F7F8FA]"
                >
                  <option value="">
                    {subLocationsForSelectedCity.length > 0
                      ? 'Select Managed Locality (Optional)'
                      : 'No sub-locations configured for city'}
                  </option>
                  {subLocationsForSelectedCity.map((sl) => (
                    <option key={sl.id} value={sl.id}>
                      {sl.name}
                      {sl.pinCode ? ` (${sl.pinCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Display Area / Micro-Market Label *
                </label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Palava, Manpada, Baner High Street"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">PIN Code (6 Digits)</label>
                <input
                  type="text"
                  maxLength={6}
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="e.g. 421204"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Property Category *</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF]"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Property Subcategory / Type
                </label>
                <input
                  type="text"
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value)}
                  placeholder="e.g. Low-Density High-Rise, Township Villa"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF]"
                />
              </div>
              {isAdminMode && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">Listing Status</label>
                    <select
                      value={listingStatus}
                      onChange={(e) => setListingStatus(e.target.value as ListingStatus)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF]"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#263B59] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featured}
                        onChange={(e) => setFeatured(e.target.checked)}
                        className="accent-[#263B59] w-4 h-4"
                      />
                      Featured Property on Homepage
                    </label>
                  </div>
                </>
              )}
            </div>

            {/* Private Verification, MahaRERA & Geospatial Fields */}
            <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-5 space-y-4">
              <p className="text-xs font-semibold text-[#263B59]">
                Private Verification, MahaRERA &amp; Geospatial Fields (Never Shown Unmasked Publicly)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Original Developer Name (Private)
                  </label>
                  <input
                    type="text"
                    value={originalDeveloperName}
                    onChange={(e) => setOriginalDeveloperName(e.target.value)}
                    placeholder="Stored confidentially for admin verification"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Original Project Name (Private)
                  </label>
                  <input
                    type="text"
                    value={originalProjectName}
                    onChange={(e) => setOriginalProjectName(e.target.value)}
                    placeholder="Stored confidentially for admin verification"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Full Property Address (Private)
                  </label>
                  <input
                    type="text"
                    value={propertyAddress}
                    onChange={(e) => setPropertyAddress(e.target.value)}
                    placeholder="Auto-filled from Google Places or enter complete street address"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Latitude (Private)</label>
                  <input
                    type="text"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="e.g. 19.1674"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Longitude (Private)</label>
                  <input
                    type="text"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="e.g. 73.0812"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    MahaRERA Registration Number(s) {isAdminMode ? '(Complete — Auto-Masked Publicly)' : '(Optional)'}
                  </label>
                  <input
                    type="text"
                    value={reraNumbersText}
                    readOnly={!isAdminMode && isEditMode}
                    onChange={(e) => setReraNumbersText(e.target.value)}
                    placeholder="e.g. P51700077356 (comma-separated for multiple phases)"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF] font-mono read-only:bg-[#EFECE7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    RERA Verification Status
                  </label>
                  <input
                    type="text"
                    value={reraVerificationStatus}
                    onChange={(e) => setReraVerificationStatus(e.target.value)}
                    placeholder="e.g. Verified against official MahaRERA registry"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                  />
                </div>

                {isAdminMode && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">Assigned Realtor</label>
                      <select
                        value={assignedRealtorId}
                        onChange={(e) => setAssignedRealtorId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                      >
                        <option value="">Platform Desk (Unassigned)</option>
                        {realtors.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.fullName} ({r.cityNames.join(', ')})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">Source Type</label>
                      <select
                        value={sourceType}
                        onChange={(e) =>
                          setSourceType(
                            e.target.value as
                              | 'Official Developer Website'
                              | 'Project Website'
                              | 'Secondary Channel Partner Reference'
                          )
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                      >
                        <option value="Official Developer Website">Official Developer Website</option>
                        <option value="Project Website">Project Website</option>
                        <option value="Secondary Channel Partner Reference">Secondary Channel Partner Reference</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">Reference Source URL</label>
                      <input
                        type="url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">
                        Published Reference Contact (Private)
                      </label>
                      <input
                        type="text"
                        value={officialContact}
                        onChange={(e) => setOfficialContact(e.target.value)}
                        placeholder="Official desk phone or email"
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-[#252B33] mb-1">Internal Admin Notes</label>
                      <textarea
                        rows={2}
                        value={adminNotes}
                        onChange={(e) => setAdminNotes(e.target.value)}
                        placeholder="Verification notes, broker commission notes, or missing field audit..."
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: CONFIGURATIONS & PRICING */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#263B59]">
                  Step 2: Configurations, Area &amp; Payment Details
                </h3>
                <p className="text-xs text-[#78818C]">
                  Manage BHK types, RERA carpet area, built-up area, price bands, booking amount, and payment notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfigurations((prev) => [
                    ...prev,
                    {
                      id: `cfg-${Date.now()}`,
                      configuration: '2 BHK',
                      carpetArea: '780 Sq. Ft.',
                      builtUpArea: '',
                      startingPrice: 95,
                      maxPrice: 115,
                      unitAvailability: 'Available',
                      bookingAmount: '₹2,00,000',
                      priceNote: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#263B59] text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Add Configuration
              </button>
            </div>

            <div className="space-y-4">
              {configurations.map((cfg, idx) => (
                <div key={cfg.id} className="border border-[#E8EBEF] bg-[#F7F8FA] p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">BHK / Type</label>
                      <input
                        type="text"
                        value={cfg.configuration}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], configuration: e.target.value };
                          setConfigurations(next);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">Carpet Area</label>
                      <input
                        type="text"
                        value={cfg.carpetArea}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], carpetArea: e.target.value };
                          setConfigurations(next);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">Built-up Area</label>
                      <input
                        type="text"
                        value={cfg.builtUpArea || ''}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], builtUpArea: e.target.value };
                          setConfigurations(next);
                        }}
                        placeholder="Optional"
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">Min Price (₹ Lakhs)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={cfg.startingPrice}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], startingPrice: Number(e.target.value) || 0 };
                          setConfigurations(next);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">Max Price (₹ Lakhs)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={cfg.maxPrice}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], maxPrice: Number(e.target.value) || 0 };
                          setConfigurations(next);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF] tabular-nums"
                      />
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div className="flex-1">
                        <label className="block text-[11px] font-medium text-[#78818C] mb-1">Availability</label>
                        <input
                          type="text"
                          value={cfg.unitAvailability}
                          onChange={(e) => {
                            const next = [...configurations];
                            next[idx] = { ...next[idx], unitAvailability: e.target.value };
                            setConfigurations(next);
                          }}
                          className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                        />
                      </div>
                      {configurations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setConfigurations((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 text-red-600 hover:bg-red-50 border border-[#E8EBEF] bg-white"
                          aria-label="Remove configuration"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">Booking Amount</label>
                      <input
                        type="text"
                        value={cfg.bookingAmount || ''}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], bookingAmount: e.target.value };
                          setConfigurations(next);
                        }}
                        placeholder="e.g. ₹2,50,000"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#78818C] mb-1">
                        Pricing / Payment Plan Note
                      </label>
                      <input
                        type="text"
                        value={cfg.priceNote || ''}
                        onChange={(e) => {
                          const next = [...configurations];
                          next[idx] = { ...next[idx], priceNote: e.target.value };
                          setConfigurations(next);
                        }}
                        placeholder="e.g. All-inclusive / On Request / 20:80 Plan"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8EBEF]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 3: HIGHLIGHTS, POSSESSION & CONSTRUCTION */}
        {step === 3 && (
          <div className="space-y-5">
            <h3 className="text-lg font-semibold text-[#263B59]">
              Step 3: Property Features, Possession &amp; Construction Details
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  ['bedrooms', 'Bedrooms / Room Configuration'],
                  ['bathrooms', 'Bathrooms'],
                  ['balconies', 'Balconies / Decks'],
                  ['possessionDate', 'Possession Date / Timeline'],
                  ['constructionStatus', 'Construction Status'],
                  ['totalTowersAndFloors', 'Total Towers & Floors'],
                  ['landParcel', 'Land Parcel / Township Size'],
                  ['floorInformation', 'Floor Information'],
                  ['parkingAvailability', 'Parking Availability'],
                ] as [keyof ListingHighlights, string][]
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">{label}</label>
                  <input
                    type="text"
                    value={String(highlights[field] ?? '')}
                    onChange={(e) => setHighlights((prev) => ({ ...prev, [field]: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF]"
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Home Loan Eligibility Percentage (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={highlights.loanEligibilityPercentage}
                  onChange={(e) =>
                    setHighlights((prev) => ({
                      ...prev,
                      loanEligibilityPercentage: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] tabular-nums"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: AMENITIES & TOP 5 STAR-MARKING */}
        {step === 4 && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-[#263B59]">
                  Step 4: Amenities, Facilities &amp; Top Five Starred Features
                </h3>
                <p className="text-xs text-[#78818C] mt-0.5">
                  Select all amenities, add any project-specific features, and click the Star icon for up to 5 Top Features.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[#263B59] bg-[#F7F8FA] border border-[#E8EBEF] px-3 py-1.5 tabular-nums">
                Starred: {featuredAmenities.length} / 5
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={customAmenityInput}
                onChange={(e) => setCustomAmenityInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomAmenity();
                  }
                }}
                placeholder="Add a custom amenity (e.g. Rooftop Observatory, Miyawaki Forest)..."
                className="flex-1 px-3.5 py-2 text-xs border border-[#E8EBEF]"
              />
              <button
                type="button"
                onClick={handleAddCustomAmenity}
                className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {combinedAmenityNames.map((name) => {
                const isSelected = selectedAmenities.includes(name);
                const isStarred = featuredAmenities.includes(name);
                return (
                  <div
                    key={name}
                    className={`border p-3 flex items-center justify-between transition-colors ${
                      isStarred
                        ? 'border-[#C8A96B] bg-[#C8A96B]/10'
                        : isSelected
                        ? 'border-[#263B59] bg-[#F7F8FA]'
                        : 'border-[#E8EBEF] bg-white'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 text-xs font-medium text-[#252B33] cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleAmenity(name)}
                        className="accent-[#263B59]"
                      />
                      <span>{name}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleToggleStar(name)}
                      title={isStarred ? 'Unstar from Top 5' : 'Star as Top 5 Feature'}
                      className="p-1.5"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          isStarred ? 'fill-[#C8A96B] text-[#C8A96B]' : 'text-[#8295A9] hover:text-[#C8A96B]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 5: DESCRIPTION & SEO METADATA */}
        {step === 5 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#263B59]">
                  Step 5: Brand-Neutral Description &amp; SEO Metadata
                </h3>
                <p className="text-xs text-[#78818C]">
                  Write or auto-generate an editorial summary, and optionally refine SEO title and description.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAutoDescription()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
                >
                  <Wand2 className="w-3.5 h-3.5" /> {description ? 'Regenerate' : 'Auto-Generate Description'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = runBrandScan();
                    if (!res.detected) {
                      setError(null);
                      setSuccessMsg('Brand-neutral check passed: No developer or branded project names detected.');
                    } else if (isAdminMode) {
                      setError(`Brand scan noticed terms: ${res.matches.join(', ')} in ${res.fields.join(', ')}`);
                    }
                  }}
                  className="px-4 py-2 border border-[#E8EBEF] text-xs font-medium text-[#263B59]"
                >
                  Run Brand Check
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#252B33] mb-1">
                Property Description (Brand-Neutral)
              </label>
              <textarea
                rows={7}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={runBrandScan}
                placeholder="Click Auto-Generate Description or write a refined, brand-neutral architectural summary..."
                className="w-full p-4 text-sm leading-relaxed border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E8EBEF] pt-5">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  SEO Meta Title (Optional — Auto-sanitized)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="Leave blank to auto-generate from Title & City"
                  className="w-full px-3.5 py-2 text-xs border border-[#E8EBEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  SEO Meta Description (Optional — Auto-sanitized)
                </label>
                <input
                  type="text"
                  maxLength={320}
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  placeholder="Concise search snippet without complete RERA or developer brands"
                  className="w-full px-3.5 py-2 text-xs border border-[#E8EBEF]"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: NEARBY PLACES */}
        {step === 6 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#263B59]">
                  Step 6: Nearby Places &amp; Location Connectivity
                </h3>
                <p className="text-xs text-[#78818C]">
                  Auto-generate brand-neutral distances or manually add, edit, and remove civic &amp; transit landmarks.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAutoNearby()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
              >
                <MapPin className="w-3.5 h-3.5" /> Auto-Generate Nearby Places
              </button>
            </div>

            {placesProviderNote && (
              <p className="text-[11px] text-[#78818C] bg-[#F7F8FA] border border-[#E8EBEF] px-3.5 py-2">
                Source: {placesProviderNote}
              </p>
            )}

            {/* Manual Add Nearby Place */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#F7F8FA] border border-[#E8EBEF] p-3">
              <select
                value={newNearbyCategory}
                onChange={(e) => setNewNearbyCategory(e.target.value as NearbyPlaceItem['category'])}
                className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
              >
                {NEARBY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newNearbyLabel}
                onChange={(e) => setNewNearbyLabel(e.target.value)}
                placeholder="Generic landmark (e.g. Proposed Metro Station)"
                className="sm:col-span-5 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
              />
              <input
                type="text"
                value={newNearbyDist}
                onChange={(e) => setNewNearbyDist(e.target.value)}
                placeholder="e.g. 5 mins / 2.2 km"
                className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
              />
              <button
                type="button"
                onClick={handleAddNearby}
                className="sm:col-span-2 px-3 py-2 bg-[#263B59] text-white text-xs font-medium inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {nearbyPlaces.length === 0 ? (
              <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-8 text-center text-xs text-[#78818C]">
                Click &ldquo;Auto-Generate Nearby Places&rdquo; or add connectivity milestones above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {nearbyPlaces.map((np, idx) => (
                  <div key={np.id} className="border border-[#E8EBEF] p-3 flex items-center gap-2">
                    <div className="flex-1 space-y-1">
                      <span className="text-[11px] font-medium text-[#C8A96B]">{np.category}</span>
                      <input
                        type="text"
                        value={np.genericLabel}
                        onChange={(e) => {
                          const next = [...nearbyPlaces];
                          next[idx] = { ...next[idx], genericLabel: e.target.value };
                          setNearbyPlaces(next);
                        }}
                        className="w-full text-xs font-medium text-[#263B59] border-b border-transparent focus:border-[#263B59] focus:outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={np.distanceText}
                      onChange={(e) => {
                        const next = [...nearbyPlaces];
                        next[idx] = { ...next[idx], distanceText: e.target.value };
                        setNearbyPlaces(next);
                      }}
                      className="w-28 text-xs font-mono text-right border border-[#E8EBEF] px-2 py-1"
                    />
                    <button
                      type="button"
                      onClick={() => setNearbyPlaces((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#78818C] hover:text-red-600"
                      aria-label="Remove nearby place"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 7: GALLERY, FLOOR PLANS, PROPERTY DOCUMENTS & VIDEO */}
        {step === 7 && (
          <div className="space-y-7">
            <h3 className="text-lg font-semibold text-[#263B59]">
              Step 7: Project Images, Floor Plans, Documents &amp; Video
            </h3>

            {/* 7A: Main Cover Image */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#263B59]">
                  Main Cover Image (Public Card &amp; Hero Image) *
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#263B59] text-[#263B59] text-xs font-medium cursor-pointer hover:bg-[#F7F8FA]">
                  <Upload className="w-3.5 h-3.5" /> Upload Cover Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileUploadToTarget(e, (dataUrl) => {
                        setMainImage(dataUrl);
                        if (!galleryImages.includes(dataUrl)) {
                          setGalleryImages((prev) => [dataUrl, ...prev]);
                        }
                      })
                    }
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-4 aspect-[4/3] border border-[#E8EBEF] bg-[#F7F8FA] overflow-hidden">
                  <ResilientImage src={mainImage} alt="Current main cover" className="w-full h-full object-cover" />
                </div>
                <div className="md:col-span-8 space-y-3">
                  <input
                    type="text"
                    value={mainImage}
                    onChange={(e) => setMainImage(e.target.value)}
                    placeholder="Enter HTTPS image URL or upload an image file"
                    className="w-full px-3.5 py-2 text-xs border border-[#E8EBEF] font-mono"
                  />
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => {
                          setMainImage(preset.url);
                          if (!galleryImages.includes(preset.url)) {
                            setGalleryImages((prev) => [preset.url, ...prev]);
                          }
                        }}
                        title={preset.label}
                        className={`border overflow-hidden ${
                          mainImage === preset.url ? 'border-[#263B59] ring-2 ring-[#263B59]' : 'border-[#E8EBEF]'
                        }`}
                      >
                        <div className="aspect-[4/3]">
                          <ResilientImage src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 7B: Project Gallery Images */}
            <div className="border-t border-[#E8EBEF] pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#263B59] flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#C8A96B]" /> Project Image Gallery ({galleryImages.length})
                  </h4>
                  <p className="text-[11px] text-[#78818C]">
                    All existing gallery photographs are preserved. Add new images, upload files, set cover, or remove individually.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#263B59] text-[#263B59] text-xs font-medium cursor-pointer hover:bg-[#F7F8FA]">
                  <Upload className="w-3.5 h-3.5" /> Upload Gallery Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileUploadToTarget(e, (dataUrl) => {
                        setGalleryImages((prev) => (prev.includes(dataUrl) ? prev : [...prev, dataUrl]));
                      })
                    }
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGalleryUrl}
                  onChange={(e) => setNewGalleryUrl(e.target.value)}
                  placeholder="Paste image URL (https://... or /src/assets/...) and click Add"
                  className="flex-1 px-3 py-2 text-xs border border-[#E8EBEF] font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const u = newGalleryUrl.trim();
                    if (!u) return;
                    if (!galleryImages.includes(u)) setGalleryImages((prev) => [...prev, u]);
                    setNewGalleryUrl('');
                  }}
                  className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
                >
                  Add Image
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {galleryImages.map((img, idx) => (
                  <div key={`${img.slice(0, 48)}-${idx}`} className="border border-[#E8EBEF] bg-[#F7F8FA] overflow-hidden">
                    <div className="aspect-[4/3] bg-white">
                      <ResilientImage src={img} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                    </div>
                    <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
                      {mainImage === img ? (
                        <span className="font-semibold text-[#26845B]">Main Cover</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setMainImage(img)}
                          className="text-[#263B59] underline"
                        >
                          Set Cover
                        </button>
                      )}
                      {galleryImages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = galleryImages.filter((_, i) => i !== idx);
                            setGalleryImages(next);
                            if (mainImage === img && next[0]) setMainImage(next[0]);
                          }}
                          className="text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 7C: Floor Plans & Master Layout */}
            <div className="border-t border-[#E8EBEF] pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#263B59]">
                    Floor Plans &amp; Master Layout ({floorPlanImages.length})
                  </h4>
                  <p className="text-[11px] text-[#78818C]">
                    Attach unit floor plans or master site plans via URL or image upload.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#263B59] text-[#263B59] text-xs font-medium cursor-pointer hover:bg-[#F7F8FA]">
                  <Upload className="w-3.5 h-3.5" /> Upload Floor Plan
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileUploadToTarget(e, (dataUrl) => {
                        setFloorPlanImages((prev) => [...prev, dataUrl]);
                        setFloorPlanConfigs((prev) => [
                          ...prev,
                          newFloorPlanConfig.trim() || `Unit Plan ${prev.length + 1}`,
                        ]);
                        setNewFloorPlanConfig('');
                      })
                    }
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newFloorPlanConfig}
                  onChange={(e) => setNewFloorPlanConfig(e.target.value)}
                  placeholder="Configuration (e.g. 2 BHK, 3 BHK, Master Layout)"
                  className="sm:col-span-4 px-3 py-2 text-xs border border-[#E8EBEF]"
                />
                <input
                  type="text"
                  value={newFloorPlanUrl}
                  onChange={(e) => setNewFloorPlanUrl(e.target.value)}
                  placeholder="Paste floor plan image URL (https://...) and click Add"
                  className="sm:col-span-6 px-3 py-2 text-xs border border-[#E8EBEF] font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const u = newFloorPlanUrl.trim();
                    if (!u) return;
                    setFloorPlanImages((prev) => [...prev, u]);
                    setFloorPlanConfigs((prev) => [
                      ...prev,
                      newFloorPlanConfig.trim() || `Unit Plan ${prev.length + 1}`,
                    ]);
                    setNewFloorPlanUrl('');
                    setNewFloorPlanConfig('');
                  }}
                  className="sm:col-span-2 px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
                >
                  Add Plan
                </button>
              </div>
              {floorPlanImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {floorPlanImages.map((fp, idx) => (
                    <div key={`${fp.slice(0, 48)}-${idx}`} className="border border-[#E8EBEF] bg-white overflow-hidden">
                      <div className="aspect-[4/3] bg-[#F7F8FA]">
                        <ResilientImage src={fp} alt={`Floor Plan ${idx + 1}`} className="w-full h-full object-contain p-1" />
                      </div>
                      <div className="p-2 space-y-1.5 text-[11px]">
                        <input
                          type="text"
                          value={floorPlanConfigs[idx] ?? `Unit Plan ${idx + 1}`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFloorPlanConfigs((prev) => {
                              const copy = [...prev];
                              copy[idx] = val;
                              return copy;
                            });
                          }}
                          placeholder="e.g. 2 BHK"
                          className="w-full px-2 py-1 border border-[#E8EBEF] text-[11px] text-[#263B59] font-medium"
                        />
                        <div className="flex items-center justify-between">
                          <span className="text-[#78818C]">Plan #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setFloorPlanImages((prev) => prev.filter((_, i) => i !== idx));
                              setFloorPlanConfigs((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            className="text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 7D: Property Documents */}
            <div className="border-t border-[#E8EBEF] pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#263B59] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#C8A96B]" /> Property Documents ({propertyDocuments.length})
                  </h4>
                  <p className="text-[11px] text-[#78818C]">
                    Attach brochures, cost sheets, floor plan PDFs, or verification documents.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#263B59] text-[#263B59] text-xs font-medium cursor-pointer hover:bg-[#F7F8FA]">
                  <Upload className="w-3.5 h-3.5" /> Upload PDF / Image Doc
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileUploadToTarget(e, (dataUrl, fileName) => {
                        setPropertyDocuments((prev) => [
                          ...prev,
                          {
                            id: `doc-${Date.now()}`,
                            title: newDocTitle.trim() || fileName,
                            docType: newDocType,
                            url: dataUrl,
                          },
                        ]);
                        setNewDocTitle('');
                      })
                    }
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#F7F8FA] border border-[#E8EBEF] p-3">
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Document Title (e.g. Project Brochure)"
                  className="sm:col-span-4 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                />
                <select
                  value={newDocType}
                  onChange={(e) => setNewDocType(e.target.value as PropertyDocumentItem['docType'])}
                  className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                >
                  {DOC_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
                <input
                  type="url"
                  value={newDocUrl}
                  onChange={(e) => setNewDocUrl(e.target.value)}
                  placeholder="Document URL (https://...)"
                  className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newDocTitle.trim() || !newDocUrl.trim()) return;
                    setPropertyDocuments((prev) => [
                      ...prev,
                      {
                        id: `doc-${Date.now()}`,
                        title: newDocTitle.trim(),
                        docType: newDocType,
                        url: newDocUrl.trim(),
                      },
                    ]);
                    setNewDocTitle('');
                    setNewDocUrl('');
                  }}
                  className="sm:col-span-2 px-3 py-2 bg-[#263B59] text-white text-xs font-medium"
                >
                  Add Doc
                </button>
              </div>
              {propertyDocuments.length > 0 && (
                <div className="divide-y divide-[#E8EBEF] border border-[#E8EBEF]">
                  {propertyDocuments.map((doc) => (
                    <div key={doc.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white">
                      <div className="min-w-0">
                        <span className="font-medium text-[#263B59]">{doc.title}</span>
                        <span className="ml-2 text-[11px] text-[#78818C]">({doc.docType})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPropertyDocuments((prev) => prev.filter((d) => d.id !== doc.id))}
                        className="text-red-600 hover:underline shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 7E: Walkthrough Video */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-[#E8EBEF] pt-5">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Video Platform</label>
                <select
                  value={videoPlatform}
                  onChange={(e) => setVideoPlatform(e.target.value as 'YouTube' | 'Vimeo' | 'Direct Video URL')}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Vimeo">Vimeo</option>
                  <option value="Direct Video URL">Direct Video URL</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Property Video URL (Optional)
                </label>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 text-sm border border-[#E8EBEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Video Thumbnail URL (Optional)
                </label>
                <input
                  type="url"
                  value={videoThumbnail}
                  onChange={(e) => setVideoThumbnail(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-[#E8EBEF]"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 8: REVIEW & SAVE / SUBMIT */}
        {step === 8 && (
          <div className="space-y-6">
            <h3 className="text-lg font-semibold text-[#263B59]">
              Step 8: Review &amp; {isEditMode ? 'Save Property Changes' : isAdminMode ? 'Create Listing' : 'Submit for Admin Approval'}
            </h3>

            <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-4 aspect-[4/3] overflow-hidden border border-[#E8EBEF] bg-white">
                <ResilientImage src={mainImage} alt={title || 'Preview'} className="w-full h-full object-cover" />
              </div>
              <div className="md:col-span-8 space-y-2 text-xs">
                <p className="text-[#78818C]">
                  {selectedCity?.stateName} → {selectedCity?.name}
                  {selectedSubLocation ? ` → ${selectedSubLocation.name}` : area ? ` → ${area}` : ''} · {selectedCategory?.name}
                </p>
                <h4 className="text-lg font-semibold text-[#263B59]">{title || 'Untitled Listing'}</h4>
                <p className="text-[#252B33] line-clamp-3">{description || 'No description added yet.'}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 text-[#78818C]">
                  <p>
                    Configurations: <strong className="text-[#263B59]">{configurations.map((c) => c.configuration).join(', ')}</strong>
                  </p>
                  <p>
                    Top 5 Starred: <strong className="text-[#263B59]">{featuredAmenities.join(', ') || 'None'}</strong>
                  </p>
                  <p>
                    Media Assets: <strong className="text-[#263B59]">{galleryImages.length} Photos · {floorPlanImages.length} Plans · {propertyDocuments.length} Docs</strong>
                  </p>
                  {isAdminMode && (
                    <p>
                      Status: <strong className="text-[#263B59]">{listingStatus}</strong>
                      {featured ? ' · Featured' : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {isAdminMode ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmitListing(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {busy ? 'Saving...' : isEditMode ? 'Save Changes' : 'Create Property Listing'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSubmitListing(true)}
                    className="px-6 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                  >
                    {busy
                      ? 'Saving...'
                      : isEditMode
                      ? 'Save Changes & Submit for Approval'
                      : 'Submit for Admin Approval'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSubmitListing(false)}
                    className="px-6 py-3 border border-[#E8EBEF] bg-white text-[#263B59] text-sm font-medium hover:border-[#263B59]"
                  >
                    {isEditMode ? 'Save Changes as Draft' : 'Save as Draft'}
                  </button>
                </>
              )}
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-5 py-3 border border-[#E8EBEF] text-sm text-[#78818C] hover:text-[#263B59]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* Step Navigation Footer */}
        <div className="pt-5 border-t border-[#E8EBEF] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium border border-[#E8EBEF] text-[#263B59] disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          <div className="flex items-center gap-2">
            {(isEditMode || isAdminMode) && step < 8 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitListing(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#26845B] text-white hover:bg-[#1f6e4b] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> {busy ? 'Saving...' : 'Save Changes'}
              </button>
            )}
            {step < 8 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(8, s + 1))}
                className="inline-flex items-center gap-1 px-5 py-2 text-xs font-medium bg-[#263B59] text-white"
              >
                Next Step <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
