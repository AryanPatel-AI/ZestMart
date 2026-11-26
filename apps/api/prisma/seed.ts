import 'dotenv/config';
import { PrismaClient, UserRole, CouponType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed script must NEVER run in production.');
  }

  console.log('Seeding ZestMart development database...');

  // 1. Users: Admin, Delivery Partner, Customer
  const admin = await prisma.user.upsert({
    where: { phone: '+919999999999' },
    update: { name: 'Aryan Admin', role: UserRole.ADMIN },
    create: {
      phone: '+919999999999',
      name: 'Aryan Admin',
      email: 'admin@zestmart.local',
      role: UserRole.ADMIN,
    },
  });

  const riderUser = await prisma.user.upsert({
    where: { phone: '+918888888888' },
    update: { name: 'Ravi Rider', role: UserRole.DELIVERY_PARTNER },
    create: {
      phone: '+918888888888',
      name: 'Ravi Rider',
      email: 'rider@zestmart.local',
      role: UserRole.DELIVERY_PARTNER,
    },
  });

  const customer = await prisma.user.upsert({
    where: { phone: '+916006892151' },
    update: { name: 'Priya Sharma' },
    create: {
      phone: '+916006892151',
      name: 'Priya Sharma',
      email: 'priya@zestmart.local',
      role: UserRole.CUSTOMER,
    },
  });

  // 2. Dark Store + Serviceable Areas
  const store = await prisma.store.upsert({
    where: { code: 'ZM-BLY-01' },
    update: {},
    create: {
      name: 'ZestMart Dark Store — Madhinath',
      code: 'ZM-BLY-01',
      address: '252, Gali Number 5, Madhinath, Bareilly',
      city: 'Bareilly',
      pincode: '243001',
      latitude: 28.367,
      longitude: 79.4304,
      openTime: '06:00',
      closeTime: '23:30',
      isAcceptingOrders: true,
      isActive: true,
      baseDeliveryFeePaise: 2000,
      freeDeliveryAbovePaise: 29900,
      handlingFeePaise: 500,
    },
  });

  const areas = [
    { pincode: '243001', locality: 'Madhinath, Bareilly', deliveryRadiusKm: 6 },
    { pincode: '243122', locality: 'FCI Colony, Bareilly', deliveryRadiusKm: 6 },
    { pincode: '243005', locality: 'Karamchari Nagar, Bareilly', deliveryRadiusKm: 6 },
  ];

  for (const area of areas) {
    await prisma.serviceableArea.upsert({
      where: { storeId_pincode: { storeId: store.id, pincode: area.pincode } },
      update: { locality: area.locality, deliveryRadiusKm: area.deliveryRadiusKm },
      create: { storeId: store.id, ...area },
    });
  }

  // Delivery Partner profile
  await prisma.deliveryPartner.upsert({
    where: { userId: riderUser.id },
    update: { storeId: store.id, isAvailable: true },
    create: {
      userId: riderUser.id,
      storeId: store.id,
      vehicleType: 'Electric Scooter',
      vehicleNumber: 'UP25ZM1024',
      isAvailable: true,
      currentLat: 28.3675,
      currentLng: 79.431,
      earningsPaise: 145000,
    },
  });

  // Sample Saved Addresses for customer
  const existingAddresses = await prisma.address.count({ where: { userId: customer.id } });
  if (existingAddresses === 0) {
    await prisma.address.createMany({
      data: [
        {
          userId: customer.id,
          label: 'Home',
          recipientName: 'Priya Sharma',
          phone: '+916006892151',
          houseNo: '252, Gali Number 5',
          building: 'Near Lalita Devi Mandir',
          street: 'Nekpur, Madhinath',
          landmark: 'Lalita Devi Mandir',
          locality: 'Madhinath',
          city: 'Bareilly',
          pincode: '243001',
          latitude: 28.3682,
          longitude: 79.4315,
          isDefault: true,
        },
        {
          userId: customer.id,
          label: 'Work',
          recipientName: 'Priya Sharma',
          phone: '+916006892151',
          houseNo: 'Plot 14, Harsh Enclave',
          building: 'Mini Bypass Road',
          street: 'Karamchari Nagar',
          landmark: 'Near FCI Godown',
          locality: 'Karamchari Nagar',
          city: 'Bareilly',
          pincode: '243005',
          latitude: 28.372,
          longitude: 79.425,
          isDefault: false,
        },
      ],
    });
  }

  // 3. Categories
  const categoryDefs = [
    {
      name: 'Dairy, Bread & Eggs',
      slug: 'dairy-bread-eggs',
      imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=300&q=80',
      sortOrder: 1,
    },
    {
      name: 'Fruits & Vegetables',
      slug: 'fruits-vegetables',
      imageUrl: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=300&q=80',
      sortOrder: 2,
    },
    {
      name: 'Cold Drinks & Juices',
      slug: 'cold-drinks-juices',
      imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=300&q=80',
      sortOrder: 3,
    },
    {
      name: 'Snacks & Munchies',
      slug: 'snacks-munchies',
      imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=300&q=80',
      sortOrder: 4,
    },
    {
      name: 'Breakfast & Instant Food',
      slug: 'breakfast-instant-food',
      imageUrl: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=300&q=80',
      sortOrder: 5,
    },
    {
      name: 'Tea, Coffee & Milk Drinks',
      slug: 'tea-coffee-milk',
      imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=300&q=80',
      sortOrder: 6,
    },
    {
      name: 'Atta, Rice & Dal',
      slug: 'atta-rice-dal',
      imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=300&q=80',
      sortOrder: 7,
    },
    {
      name: 'Masala, Oil & More',
      slug: 'masala-oil-more',
      imageUrl: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=300&q=80',
      sortOrder: 8,
    },
    {
      name: 'Bakery & Biscuits',
      slug: 'bakery-biscuits',
      imageUrl: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=300&q=80',
      sortOrder: 9,
    },
    {
      name: 'Pharma & Wellness',
      slug: 'pharma-wellness',
      imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=300&q=80',
      sortOrder: 10,
    },
    {
      name: 'Personal Care',
      slug: 'personal-care',
      imageUrl: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=300&q=80',
      sortOrder: 11,
    },
    {
      name: 'Pet Care',
      slug: 'pet-care',
      imageUrl: 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=300&q=80',
      sortOrder: 12,
    },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categoryDefs) {
    const record = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, imageUrl: cat.imageUrl, sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap.set(cat.slug, record.id);
  }

  // 4. Products, Images, Store Inventory & Prices
  const products = [
    {
      name: 'Amul Taaza Toned Fresh Milk',
      slug: 'amul-taaza-toned-milk-500ml',
      description: 'Pasteurised toned milk for daily tea, coffee, and cereals.',
      brand: 'Amul',
      categorySlug: 'dairy-bread-eggs',
      sku: 'ZM-DAI-001',
      unitLabel: '500 ml',
      mrpPaise: 2900,
      sellingPricePaise: 2800,
      stock: 60,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=400&q=80',
    },
    {
      name: 'Harvest Gold White Bread',
      slug: 'harvest-gold-white-bread-400g',
      description: 'Soft, freshly baked white sandwich bread.',
      brand: 'Harvest Gold',
      categorySlug: 'dairy-bread-eggs',
      sku: 'ZM-DAI-002',
      unitLabel: '400 g',
      mrpPaise: 4500,
      sellingPricePaise: 4200,
      stock: 40,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400&q=80',
    },
    {
      name: 'Amul Pasteurised Butter',
      slug: 'amul-butter-100g',
      description: 'Utterly butterly delicious salted table butter.',
      brand: 'Amul',
      categorySlug: 'dairy-bread-eggs',
      sku: 'ZM-DAI-003',
      unitLabel: '100 g',
      mrpPaise: 6000,
      sellingPricePaise: 5800,
      stock: 45,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=400&q=80',
    },
    {
      name: 'Farm Fresh White Eggs (Pack of 6)',
      slug: 'farm-fresh-white-eggs-6pcs',
      description: 'Hygienically packed protein-rich table eggs.',
      brand: 'Eggoz',
      categorySlug: 'dairy-bread-eggs',
      sku: 'ZM-DAI-004',
      unitLabel: '6 pcs',
      mrpPaise: 6500,
      sellingPricePaise: 5400,
      stock: 35,
      isTrending: true,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?w=400&q=80',
    },
    {
      name: 'Fresh Red Tomatoes (Hybrid)',
      slug: 'fresh-red-tomatoes-500g',
      description: 'Farm-picked juicy red tomatoes.',
      brand: 'ZestFresh',
      categorySlug: 'fruits-vegetables',
      sku: 'ZM-FRU-001',
      unitLabel: '500 g',
      mrpPaise: 3500,
      sellingPricePaise: 2400,
      stock: 80,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=400&q=80',
    },
    {
      name: 'Robusta Bananas',
      slug: 'robusta-bananas-6pcs',
      description: 'Naturally ripened sweet yellow bananas.',
      brand: 'ZestFresh',
      categorySlug: 'fruits-vegetables',
      sku: 'ZM-FRU-002',
      unitLabel: '6 pcs',
      mrpPaise: 5000,
      sellingPricePaise: 3800,
      stock: 55,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=400&q=80',
    },
    {
      name: 'Red Onions',
      slug: 'red-onions-1kg',
      description: 'Crisp Nasik red onions for everyday cooking.',
      brand: 'ZestFresh',
      categorySlug: 'fruits-vegetables',
      sku: 'ZM-FRU-003',
      unitLabel: '1 kg',
      mrpPaise: 6000,
      sellingPricePaise: 4600,
      stock: 70,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=400&q=80',
    },
    {
      name: 'Lay’s India’s Magic Masala Chips',
      slug: 'lays-magic-masala-50g',
      description: 'Crispy potato chips with signature Indian spice blend.',
      brand: "Lay's",
      categorySlug: 'snacks-munchies',
      sku: 'ZM-SNK-001',
      unitLabel: '50 g',
      mrpPaise: 2000,
      sellingPricePaise: 2000,
      stock: 90,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=400&q=80',
    },
    {
      name: 'Haldiram’s Aloo Bhujia',
      slug: 'haldirams-aloo-bhujia-200g',
      description: 'Crunchy spiced potato and gram flour sev.',
      brand: "Haldiram's",
      categorySlug: 'snacks-munchies',
      sku: 'ZM-SNK-002',
      unitLabel: '200 g',
      mrpPaise: 5500,
      sellingPricePaise: 4700,
      stock: 48,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?w=400&q=80',
    },
    {
      name: 'Coca-Cola Zero Sugar',
      slug: 'coca-cola-zero-sugar-750ml',
      description: 'Refreshing chilled cola with zero sugar.',
      brand: 'Coca-Cola',
      categorySlug: 'cold-drinks-juices',
      sku: 'ZM-BEV-001',
      unitLabel: '750 ml',
      mrpPaise: 4500,
      sellingPricePaise: 4000,
      stock: 50,
      isTrending: true,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&q=80',
    },
    {
      name: 'Real Fruit Power Mixed Fruit Juice',
      slug: 'real-mixed-fruit-juice-1l',
      description: 'Rich blend of 9 fruits with no added preservatives.',
      brand: 'Real',
      categorySlug: 'cold-drinks-juices',
      sku: 'ZM-BEV-002',
      unitLabel: '1 L',
      mrpPaise: 13000,
      sellingPricePaise: 10900,
      stock: 30,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400&q=80',
    },
    {
      name: 'Maggi 2-Minute Masala Noodles (Pack of 4)',
      slug: 'maggi-masala-noodles-280g',
      description: 'India’s favourite instant masala noodles.',
      brand: 'Maggi',
      categorySlug: 'breakfast-instant-food',
      sku: 'ZM-BRK-001',
      unitLabel: '280 g',
      mrpPaise: 6000,
      sellingPricePaise: 5600,
      stock: 65,
      isTrending: true,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=400&q=80',
    },
    {
      name: 'Tata Tea Gold',
      slug: 'tata-tea-gold-500g',
      description: '15% gently rolled long leaves for rich aroma and taste.',
      brand: 'Tata Tea',
      categorySlug: 'tea-coffee-milk',
      sku: 'ZM-TEA-001',
      unitLabel: '500 g',
      mrpPaise: 31000,
      sellingPricePaise: 26500,
      stock: 32,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400&q=80',
    },
    {
      name: 'Aashirvaad Shudh Chakki Atta',
      slug: 'aashirvaad-chakki-atta-5kg',
      description: '100% whole wheat flour for soft rotis.',
      brand: 'Aashirvaad',
      categorySlug: 'atta-rice-dal',
      sku: 'ZM-ATT-001',
      unitLabel: '5 kg',
      mrpPaise: 26500,
      sellingPricePaise: 23500,
      stock: 25,
      isTrending: false,
      isBestSeller: true,
      imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400&q=80',
    },
    {
      name: 'Fortune Sunlite Refined Sunflower Oil',
      slug: 'fortune-sunflower-oil-1l',
      description: 'Light and healthy cooking oil rich in vitamins.',
      brand: 'Fortune',
      categorySlug: 'masala-oil-more',
      sku: 'ZM-OIL-001',
      unitLabel: '1 L',
      mrpPaise: 17500,
      sellingPricePaise: 14900,
      stock: 40,
      isTrending: true,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=400&q=80',
    },
    {
      name: 'Britannia Good Day Cashew Cookies',
      slug: 'britannia-good-day-cashew-200g',
      description: 'Rich butter and cashew cookies for tea time.',
      brand: 'Britannia',
      categorySlug: 'bakery-biscuits',
      sku: 'ZM-BAK-001',
      unitLabel: '200 g',
      mrpPaise: 4500,
      sellingPricePaise: 3800,
      stock: 50,
      isTrending: false,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400&q=80',
    },
    {
      name: 'Eno Fruit Salt Lemon Sachet (Pack of 6)',
      slug: 'eno-fruit-salt-lemon-6pcs',
      description: 'Fast relief from acidity in 6 seconds.',
      brand: 'Eno',
      categorySlug: 'pharma-wellness',
      sku: 'ZM-PHM-001',
      unitLabel: '6 x 5 g',
      mrpPaise: 6000,
      sellingPricePaise: 5400,
      stock: 45,
      isTrending: false,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&q=80',
    },
    {
      name: 'Pedigree Adult Dry Dog Food',
      slug: 'pedigree-adult-dog-food-1kg',
      description: 'Complete balanced nutrition with chicken and vegetables.',
      brand: 'Pedigree',
      categorySlug: 'pet-care',
      sku: 'ZM-PET-001',
      unitLabel: '1.2 kg',
      mrpPaise: 34000,
      sellingPricePaise: 29900,
      stock: 18,
      isTrending: false,
      isBestSeller: false,
      imageUrl: 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=400&q=80',
    },
  ];

  for (const p of products) {
    const categoryId = categoryMap.get(p.categorySlug)!;
    const prod = await prisma.product.upsert({
      where: { slug: p.slug },
      update: {
        name: p.name,
        description: p.description,
        brand: p.brand,
        categoryId,
        unitLabel: p.unitLabel,
        isTrending: p.isTrending,
        isBestSeller: p.isBestSeller,
        isActive: true,
      },
      create: {
        name: p.name,
        slug: p.slug,
        description: p.description,
        brand: p.brand,
        categoryId,
        sku: p.sku,
        unitLabel: p.unitLabel,
        isTrending: p.isTrending,
        isBestSeller: p.isBestSeller,
        isActive: true,
      },
    });

    const existingImages = await prisma.productImage.count({ where: { productId: prod.id } });
    if (existingImages === 0) {
      await prisma.productImage.create({
        data: {
          productId: prod.id,
          imageUrl: p.imageUrl,
          altText: p.name,
          isPrimary: true,
        },
      });
    }

    const existingInv = await prisma.storeInventory.findFirst({
      where: { storeId: store.id, productId: prod.id, variantId: null },
    });
    if (!existingInv) {
      await prisma.storeInventory.create({
        data: {
          storeId: store.id,
          productId: prod.id,
          availableQty: p.stock,
          reservedQty: 0,
          lowStockThreshold: 10,
        },
      });
    }

    const existingPrice = await prisma.productPrice.findFirst({
      where: { storeId: store.id, productId: prod.id, variantId: null },
    });
    if (!existingPrice) {
      await prisma.productPrice.create({
        data: {
          storeId: store.id,
          productId: prod.id,
          mrpPaise: p.mrpPaise,
          sellingPricePaise: p.sellingPricePaise,
        },
      });
    }
  }

  // 5. Promotional Banners
  const existingBanners = await prisma.banner.count();
  if (existingBanners === 0) {
    await prisma.banner.createMany({
      data: [
        {
          title: 'Stock up on daily essentials',
          subtitle: 'Get farm-fresh goodness & a range of exotic fruits, vegetables, eggs & more',
          ctaText: 'Shop Now',
          imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=900&q=80',
          linkUrl: '/category/fruits-vegetables',
          placement: 'HERO',
          bgColor: '#0c831f',
          sortOrder: 1,
        },
        {
          title: 'Pharmacy at your doorstep!',
          subtitle: 'Cough syrups, pain relief sprays & more',
          ctaText: 'Order Now',
          imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=500&q=80',
          linkUrl: '/category/pharma-wellness',
          placement: 'PROMO_STRIP',
          bgColor: '#0f766e',
          sortOrder: 1,
        },
        {
          title: 'Pet care supplies at your door',
          subtitle: 'Food, treats, toys & more',
          ctaText: 'Order Now',
          imageUrl: 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=500&q=80',
          linkUrl: '/category/pet-care',
          placement: 'PROMO_STRIP',
          bgColor: '#f59e0b',
          sortOrder: 2,
        },
        {
          title: 'Breakfast & Dairy in minutes',
          subtitle: 'Fresh milk, bread, butter & eggs delivered fast',
          ctaText: 'Order Now',
          imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500&q=80',
          linkUrl: '/category/dairy-bread-eggs',
          placement: 'PROMO_STRIP',
          bgColor: '#3b82f6',
          sortOrder: 3,
        },
      ],
    });
  }

  // 6. Coupons
  await prisma.coupon.upsert({
    where: { code: 'ZEST50' },
    update: {},
    create: {
      code: 'ZEST50',
      description: 'Flat ₹50 off on orders above ₹199',
      type: CouponType.FLAT,
      discountValue: 5000,
      minOrderPaise: 19900,
      usageLimit: 500,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
  });

  await prisma.coupon.upsert({
    where: { code: 'FRESH10' },
    update: {},
    create: {
      code: 'FRESH10',
      description: '10% off up to ₹100 on orders above ₹299',
      type: CouponType.PERCENTAGE,
      discountValue: 10,
      maxDiscountPaise: 10000,
      minOrderPaise: 29900,
      usageLimit: 500,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
  });

  // 7. Platform Settings
  await prisma.platformSetting.upsert({
    where: { key: 'checkout_config' },
    update: {},
    create: {
      key: 'checkout_config',
      value: {
        codEnabled: true,
        defaultTaxPercent: 0,
        handlingFeePaise: 500,
        supportPhone: '+91 1800-123-4567',
        supportEmail: 'support@zestmart.local',
      },
    },
  });

  console.log('Seed completed:', { admin: admin.phone, rider: riderUser.phone, customer: customer.phone });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
