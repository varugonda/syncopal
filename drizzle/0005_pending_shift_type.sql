-- Pending shift type: half-color / half-white chips on hospital calendar screenshots
insert into shift_types (user_id, key, label, is_off, default_start, default_end, color, is_system)
select null::uuid, 'pending', 'Pending', true, null::time, null::time, '#d4a017', true
where not exists (
  select 1 from shift_types st where st.key = 'pending' and st.user_id is null
);

update shift_types
set color = '#d4a017', label = 'Pending', is_off = true
where key = 'pending' and is_system = true and user_id is null;
