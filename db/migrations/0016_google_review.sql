-- Google yorum istegi: salonun Google yorum baglantisi ve randevu basina "yorum istendi" zamani.
alter table tenants
  add column google_review_url text check (google_review_url is null or (google_review_url ~ '^https://' and char_length(google_review_url) <= 500));
alter table appointments add column review_requested_at timestamptz;
