-- RasoiOS Complete PostgreSQL Schema & Row Level Security (Supabase Migration)
-- Timezone default: Asia/Dhaka | Monetary values: integer paisa (100 paisa = 1 BDT)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_templates (
  slug TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  description_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO public.menu_templates (slug, name_en, name_bn, description_en, sort_order) VALUES
  ('classic', 'Classic Restaurant', 'ক্লাসিক রেস্তোরাঁ', 'Elegant editorial layout with traditional course dividers', 1),
  ('modern_cards', 'Modern Cards', 'মডার্ন কার্ডস', 'Visual dish cards optimized for food photography', 2),
  ('minimal', 'Minimal Menu', 'মিনিমাল মেনু', 'Fast, ultra-clean list browsing for mobile connections', 3),
  ('premium_dark', 'Premium Dark', 'প্রিমিয়াম ডার্ক', 'Luxurious obsidian and gold fine-dining presentation', 4),
  ('bengali_heritage', 'Bengali Heritage', 'বাঙালি ঐতিহ্য', 'Warm Bangladeshi cultural motifs with contemporary clarity', 5)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  address TEXT NOT NULL,
  monthly_fee_paisa BIGINT NOT NULL DEFAULT 0 CHECK (monthly_fee_paisa >= 0),
  active_template_slug TEXT NOT NULL DEFAULT 'modern_cards' REFERENCES public.menu_templates(slug),
  timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  qr_style_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  phone TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  is_platform_admin BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.restaurant_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('owner', 'waiter', 'chef')),
  short_address TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.subscription_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  period_month TEXT NOT NULL,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa >= 0),
  status TEXT NOT NULL CHECK (status IN ('paid', 'due', 'waived')),
  note TEXT NOT NULL DEFAULT '',
  recorded_by_user_id UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.restaurant_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  table_number TEXT NOT NULL,
  display_name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  current_session_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, table_number)
);

CREATE TABLE IF NOT EXISTS public.table_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opened_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  closed_by_user_id UUID REFERENCES public.user_profiles(id),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.menu_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  name_bn TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE RESTRICT,
  name_bn TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_bn TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  price_paisa BIGINT NOT NULL CHECK (price_paisa >= 0),
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT true,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES public.table_sessions(id) ON DELETE RESTRICT,
  order_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'preparing', 'ready', 'picked_up', 'cancelled')),
  created_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  picked_up_by_user_id UUID REFERENCES public.user_profiles(id),
  picked_up_at TIMESTAMPTZ,
  bill_id UUID,
  has_kitchen_modification BOOLEAN NOT NULL DEFAULT false,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
  item_name_bn TEXT NOT NULL,
  item_name_en TEXT NOT NULL,
  unit_price_paisa BIGINT NOT NULL CHECK (unit_price_paisa >= 0),
  original_quantity INTEGER NOT NULL CHECK (original_quantity > 0),
  current_quantity INTEGER NOT NULL CHECK (current_quantity >= 0),
  customizations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_item_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  previous_qty INTEGER NOT NULL,
  new_qty INTEGER NOT NULL CHECK (new_qty >= 0),
  reason TEXT NOT NULL,
  was_already_served BOOLEAN NOT NULL DEFAULT false,
  adjusted_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  table_id UUID NOT NULL REFERENCES public.restaurant_tables(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES public.table_sessions(id) ON DELETE RESTRICT,
  bill_number INTEGER NOT NULL,
  original_total_paisa BIGINT NOT NULL CHECK (original_total_paisa >= 0),
  discount_paisa BIGINT NOT NULL DEFAULT 0 CHECK (discount_paisa >= 0),
  final_total_paisa BIGINT NOT NULL CHECK (final_total_paisa >= 0),
  paid_amount_paisa BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_paisa >= 0),
  due_amount_paisa BIGINT NOT NULL DEFAULT 0 CHECK (due_amount_paisa >= 0),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  due_note TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bill_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  bill_id UUID NOT NULL REFERENCES public.bills(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  item_name_bn TEXT NOT NULL,
  item_name_en TEXT NOT NULL,
  unit_price_paisa BIGINT NOT NULL,
  original_quantity INTEGER NOT NULL,
  billed_quantity INTEGER NOT NULL,
  line_total_paisa BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  bill_id UUID REFERENCES public.bills(id) ON DELETE RESTRICT,
  direct_sale_id UUID,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'bkash', 'nagad', 'card', 'other')),
  collected_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.due_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  bill_id UUID REFERENCES public.bills(id) ON DELETE RESTRICT,
  direct_sale_id UUID,
  customer_label TEXT NOT NULL DEFAULT '',
  due_amount_paisa BIGINT NOT NULL CHECK (due_amount_paisa >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  recorded_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.direct_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  sale_number INTEGER NOT NULL,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_paisa BIGINT NOT NULL CHECK (total_paisa >= 0),
  paid_amount_paisa BIGINT NOT NULL CHECK (paid_amount_paisa >= 0),
  due_amount_paisa BIGINT NOT NULL CHECK (due_amount_paisa >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bkash', 'nagad', 'card', 'other')),
  due_reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.orders(id) ON DELETE RESTRICT,
  type TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  title_en TEXT NOT NULL,
  target_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES public.user_profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.restaurant_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_restaurant ON public.restaurant_memberships(restaurant_id, role, status);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_status ON public.orders(restaurant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bills_restaurant_created ON public.bills(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_collector ON public.payments(restaurant_id, collected_by_user_id, collected_at DESC);
CREATE INDEX IF NOT EXISTS idx_menu_items_public ON public.menu_items(restaurant_id, is_archived, sort_order);

-- Row Level Security Helper Functions
CREATE OR REPLACE FUNCTION public.is_platform_admin() RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND is_platform_admin = true AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_restaurant_role(target_restaurant UUID, allowed_roles TEXT[]) RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_memberships m
    JOIN public.restaurants r ON r.id = m.restaurant_id
    JOIN public.user_profiles u ON u.id = m.user_id
    WHERE m.restaurant_id = target_restaurant
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND r.status = 'active'
      AND u.is_active = true
      AND m.role = ANY(allowed_roles)
  );
$$;

-- Enable RLS across all tenant & sensitive tables
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.due_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Public QR Menu Read Policies (Active restaurants & non-archived items only)
CREATE POLICY public_read_active_restaurants ON public.restaurants
  FOR SELECT USING (status = 'active' OR public.is_platform_admin());

CREATE POLICY public_read_active_categories ON public.menu_categories
  FOR SELECT USING (
    is_active = true AND EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id AND r.status = 'active')
    OR public.has_restaurant_role(restaurant_id, ARRAY['owner','waiter','chef'])
  );

CREATE POLICY public_read_menu_items ON public.menu_items
  FOR SELECT USING (
    (is_archived = false AND EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id AND r.status = 'active'))
    OR public.has_restaurant_role(restaurant_id, ARRAY['owner','waiter','chef'])
  );

-- Tenant Isolation Policies
CREATE POLICY tenant_orders_access ON public.orders
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['owner','waiter','chef']));

CREATE POLICY waiter_create_orders ON public.orders
  FOR INSERT WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['waiter']));

CREATE POLICY owner_manage_menu ON public.menu_items
  FOR ALL USING (public.has_restaurant_role(restaurant_id, ARRAY['owner']));

CREATE POLICY owner_waiter_bills_read ON public.bills
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['owner','waiter']));

CREATE POLICY owner_direct_sales ON public.direct_sales
  FOR ALL USING (public.has_restaurant_role(restaurant_id, ARRAY['owner']));
