-- Remove system "Mid" shift type and any rows that depend on it.
delete from shift_color_prefs
where shift_type_id in (
  select id from shift_types where key = 'mid' and is_system = true and user_id is null
);

delete from shift_time_prefs
where shift_type_id in (
  select id from shift_types where key = 'mid' and is_system = true and user_id is null
);

update users
set default_shift_type_id = null
where default_shift_type_id in (
  select id from shift_types where key = 'mid' and is_system = true and user_id is null
);

delete from shifts
where shift_type_id in (
  select id from shift_types where key = 'mid' and is_system = true and user_id is null
);

delete from shift_types
where key = 'mid' and is_system = true and user_id is null;
