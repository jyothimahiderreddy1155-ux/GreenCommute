import type { DatabaseSync } from "node:sqlite";

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS app_secrets (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        preferred_mode TEXT NOT NULL DEFAULT 'car_petrol',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        theme TEXT NOT NULL DEFAULT 'light',
        currency TEXT NOT NULL DEFAULT 'INR',
        petrol_price_per_l REAL NOT NULL DEFAULT 102.0,
        diesel_price_per_l REAL NOT NULL DEFAULT 89.0,
        electricity_price_per_kwh REAL NOT NULL DEFAULT 8.0,
        bus_fare_flat REAL NOT NULL DEFAULT 35.0,
        metro_fare_flat REAL NOT NULL DEFAULT 45.0,
        train_fare_flat REAL NOT NULL DEFAULT 30.0,
        grid_emission_factor_kg_per_kwh REAL NOT NULL DEFAULT 0.716,
        notify_upcoming_trips INTEGER NOT NULL DEFAULT 1,
        notify_traffic_incidents INTEGER NOT NULL DEFAULT 1,
        notify_monthly_summary INTEGER NOT NULL DEFAULT 1,
        notify_achievements INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        mode TEXT NOT NULL,
        fuel_type TEXT NOT NULL,
        efficiency_km_per_unit REAL NOT NULL,
        efficiency_unit TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_vehicles_user ON vehicles(user_id);

      CREATE TABLE IF NOT EXISTS routes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        origin_label TEXT NOT NULL,
        origin_lat REAL NOT NULL,
        origin_lon REAL NOT NULL,
        destination_label TEXT NOT NULL,
        destination_lat REAL NOT NULL,
        destination_lon REAL NOT NULL,
        mode TEXT NOT NULL,
        provider TEXT NOT NULL,
        distance_meters REAL NOT NULL,
        duration_seconds REAL NOT NULL,
        traffic_delay_seconds REAL NOT NULL DEFAULT 0,
        geometry_json TEXT NOT NULL,
        is_locked INTEGER NOT NULL DEFAULT 0,
        confirmed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_routes_user ON routes(user_id);

      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        route_id TEXT REFERENCES routes(id) ON DELETE SET NULL,
        vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
        origin_label TEXT NOT NULL,
        origin_lat REAL NOT NULL,
        origin_lon REAL NOT NULL,
        destination_label TEXT NOT NULL,
        destination_lat REAL NOT NULL,
        destination_lon REAL NOT NULL,
        mode TEXT NOT NULL,
        provider TEXT NOT NULL,
        distance_meters REAL NOT NULL,
        duration_seconds REAL NOT NULL,
        actual_duration_seconds REAL,
        passengers INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'completed',
        traffic_condition TEXT,
        traffic_delay_seconds REAL NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_trips_user_started ON trips(user_id, started_at DESC);

      CREATE TABLE IF NOT EXISTS scheduled_trips (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        origin_label TEXT NOT NULL,
        origin_lat REAL NOT NULL,
        origin_lon REAL NOT NULL,
        destination_label TEXT NOT NULL,
        destination_lat REAL NOT NULL,
        destination_lon REAL NOT NULL,
        travel_date TEXT NOT NULL,
        departure_time TEXT NOT NULL,
        mode TEXT NOT NULL,
        passengers INTEGER NOT NULL DEFAULT 1,
        return_journey INTEGER NOT NULL DEFAULT 0,
        return_time TEXT,
        recurrence TEXT NOT NULL DEFAULT 'once',
        custom_days_json TEXT,
        distance_meters REAL NOT NULL,
        duration_seconds REAL NOT NULL,
        estimated_co2_kg REAL NOT NULL,
        estimated_cost REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'scheduled',
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_scheduled_user_date ON scheduled_trips(user_id, travel_date);

      CREATE TABLE IF NOT EXISTS emission_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        mode TEXT NOT NULL,
        distance_km REAL NOT NULL,
        passengers INTEGER NOT NULL DEFAULT 1,
        total_co2_kg REAL NOT NULL,
        co2_per_km_kg REAL NOT NULL,
        co2_per_passenger_kg REAL NOT NULL,
        baseline_co2_kg REAL NOT NULL,
        co2_saved_kg REAL NOT NULL,
        factor_source TEXT NOT NULL,
        factor_value REAL NOT NULL,
        factor_unit TEXT NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_emissions_user ON emission_records(user_id, recorded_at DESC);

      CREATE TABLE IF NOT EXISTS cost_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        mode TEXT NOT NULL,
        currency TEXT NOT NULL,
        total_cost REAL NOT NULL,
        cost_per_km REAL NOT NULL,
        cost_per_passenger REAL NOT NULL,
        energy_or_fuel_used REAL NOT NULL,
        energy_unit TEXT NOT NULL,
        assumptions TEXT NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_costs_user ON cost_records(user_id, recorded_at DESC);

      CREATE TABLE IF NOT EXISTS traffic_observations (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        location_label TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        frc TEXT,
        current_speed_kmh REAL NOT NULL,
        free_flow_speed_kmh REAL NOT NULL,
        current_travel_time_sec REAL NOT NULL,
        free_flow_travel_time_sec REAL NOT NULL,
        delay_seconds REAL NOT NULL DEFAULT 0,
        congestion_ratio REAL NOT NULL,
        incident_count INTEGER NOT NULL DEFAULT 0,
        road_closure INTEGER NOT NULL DEFAULT 0,
        provider TEXT NOT NULL,
        observed_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_traffic_obs_time ON traffic_observations(observed_at DESC);

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS achievements (
        code TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        metric TEXT NOT NULL,
        threshold REAL NOT NULL,
        badge_color TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_achievements (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        achievement_code TEXT NOT NULL REFERENCES achievements(code) ON DELETE CASCADE,
        unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, achievement_code)
      );
    `,
  },
  {
    version: 2,
    name: "seed_achievement_definitions",
    sql: `
      INSERT OR IGNORE INTO achievements (code, title, description, category, metric, threshold, badge_color) VALUES
        ('first_green_trip', 'First Green Trip', 'Complete your first sustainable low-emission trip (walk, cycle, e-scooter, EV, bus, metro, or train).', 'Milestone', 'sustainable_trips', 1, 'emerald'),
        ('ten_sustainable_trips', '10 Sustainable Trips', 'Complete 10 sustainable journeys instead of solo petrol/diesel driving.', 'Consistency', 'sustainable_trips', 10, 'teal'),
        ('cycling_100km', '100 km Cycling', 'Cycle a cumulative total of 100 km across recorded trips.', 'Active Mobility', 'cycling_km', 100, 'green'),
        ('public_transit_champion', 'Public Transport Champion', 'Complete 5 journeys by bus, metro, or train.', 'Public Transit', 'transit_trips', 5, 'cyan'),
        ('carbon_saver_25', 'Carbon Saver', 'Save at least 25 kg of CO2e compared to the petrol car baseline.', 'Climate Impact', 'co2_saved_kg', 25, 'emerald'),
        ('zero_emission_journey', 'Zero-Emission Journey', 'Complete a trip by walking or cycling with zero operational tailpipe emissions.', 'Zero Emission', 'zero_emission_trips', 1, 'lime');
    `,
  },
  {
    version: 3,
    name: "gtfs_multi_provider_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS gtfs_feeds (
        provider_id TEXT PRIMARY KEY,
        provider_name TEXT NOT NULL,
        mode TEXT NOT NULL,
        source_type TEXT NOT NULL,
        attribution TEXT NOT NULL,
        static_url TEXT NOT NULL,
        rt_vehicles_url TEXT,
        rt_trip_updates_url TEXT,
        status TEXT NOT NULL DEFAULT 'unconfigured',
        last_sync_started_at TEXT,
        last_sync_at TEXT,
        feed_start_date TEXT,
        feed_end_date TEXT,
        feed_version TEXT,
        agency_name TEXT,
        routes_count INTEGER NOT NULL DEFAULT 0,
        stops_count INTEGER NOT NULL DEFAULT 0,
        trips_count INTEGER NOT NULL DEFAULT 0,
        stop_times_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT
      );

      CREATE TABLE IF NOT EXISTS gtfs_agencies (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        agency_id TEXT NOT NULL,
        agency_name TEXT NOT NULL,
        agency_url TEXT,
        agency_timezone TEXT,
        PRIMARY KEY (provider_id, agency_id)
      );

      CREATE TABLE IF NOT EXISTS gtfs_routes (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        route_id TEXT NOT NULL,
        agency_id TEXT,
        route_short_name TEXT,
        route_long_name TEXT,
        route_desc TEXT,
        route_type INTEGER NOT NULL,
        route_color TEXT,
        PRIMARY KEY (provider_id, route_id)
      );
      CREATE INDEX IF NOT EXISTS idx_gtfs_routes_name ON gtfs_routes(provider_id, route_short_name, route_long_name);

      CREATE TABLE IF NOT EXISTS gtfs_stops (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        stop_id TEXT NOT NULL,
        stop_code TEXT,
        stop_name TEXT NOT NULL,
        stop_lat REAL NOT NULL,
        stop_lon REAL NOT NULL,
        location_type TEXT,
        parent_station TEXT,
        zone_id TEXT,
        PRIMARY KEY (provider_id, stop_id)
      );
      CREATE INDEX IF NOT EXISTS idx_gtfs_stops_geo ON gtfs_stops(provider_id, stop_lat, stop_lon);
      CREATE INDEX IF NOT EXISTS idx_gtfs_stops_name ON gtfs_stops(stop_name);

      CREATE TABLE IF NOT EXISTS gtfs_calendar (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        service_id TEXT NOT NULL,
        monday INTEGER NOT NULL,
        tuesday INTEGER NOT NULL,
        wednesday INTEGER NOT NULL,
        thursday INTEGER NOT NULL,
        friday INTEGER NOT NULL,
        saturday INTEGER NOT NULL,
        sunday INTEGER NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        PRIMARY KEY (provider_id, service_id)
      );

      CREATE TABLE IF NOT EXISTS gtfs_calendar_dates (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        service_id TEXT NOT NULL,
        date TEXT NOT NULL,
        exception_type INTEGER NOT NULL,
        PRIMARY KEY (provider_id, service_id, date)
      );

      CREATE TABLE IF NOT EXISTS gtfs_trips (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        trip_id TEXT NOT NULL,
        route_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        trip_headsign TEXT,
        direction_id INTEGER,
        shape_id TEXT,
        PRIMARY KEY (provider_id, trip_id)
      );
      CREATE INDEX IF NOT EXISTS idx_gtfs_trips_route ON gtfs_trips(provider_id, route_id);

      CREATE TABLE IF NOT EXISTS gtfs_stop_times (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        trip_id TEXT NOT NULL,
        stop_id TEXT NOT NULL,
        stop_sequence INTEGER NOT NULL,
        arrival_time TEXT NOT NULL,
        departure_time TEXT NOT NULL,
        arrival_seconds INTEGER NOT NULL,
        departure_seconds INTEGER NOT NULL,
        PRIMARY KEY (provider_id, trip_id, stop_sequence)
      );
      CREATE INDEX IF NOT EXISTS idx_gtfs_stop_times_stop ON gtfs_stop_times(provider_id, stop_id, departure_seconds);

      CREATE TABLE IF NOT EXISTS gtfs_fare_attributes (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        fare_id TEXT NOT NULL,
        price REAL NOT NULL,
        currency_type TEXT NOT NULL,
        payment_method INTEGER,
        transfers INTEGER,
        PRIMARY KEY (provider_id, fare_id)
      );

      CREATE TABLE IF NOT EXISTS gtfs_fare_rules (
        provider_id TEXT NOT NULL REFERENCES gtfs_feeds(provider_id) ON DELETE CASCADE,
        fare_id TEXT NOT NULL,
        route_id TEXT,
        origin_id TEXT,
        destination_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_gtfs_fare_rules_od ON gtfs_fare_rules(provider_id, origin_id, destination_id);
    `,
  },
  {
    version: 4,
    name: "multi_pollutant_and_group_trips",
    sql: `
      ALTER TABLE emission_records ADD COLUMN co_g REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN nox_g REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN pm25_g REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN pm10_g REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN voc_g REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN direct_co2_kg REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN indirect_co2_kg REAL NOT NULL DEFAULT 0;
      ALTER TABLE emission_records ADD COLUMN traffic_level TEXT NOT NULL DEFAULT 'free_flow';
      ALTER TABLE emission_records ADD COLUMN adjusted_fuel_used REAL NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS group_trips (
        id TEXT PRIMARY KEY,
        creator_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        origin_label TEXT NOT NULL,
        origin_lat REAL NOT NULL,
        origin_lon REAL NOT NULL,
        destination_label TEXT NOT NULL,
        destination_lat REAL NOT NULL,
        destination_lon REAL NOT NULL,
        invite_code TEXT NOT NULL UNIQUE,
        distance_meters REAL NOT NULL,
        duration_seconds REAL NOT NULL,
        no_traffic_duration_seconds REAL NOT NULL,
        traffic_level TEXT NOT NULL DEFAULT 'free_flow',
        provider TEXT NOT NULL,
        departure_at TEXT,
        status TEXT NOT NULL DEFAULT 'planned',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_group_trips_invite ON group_trips(invite_code);

      CREATE TABLE IF NOT EXISTS group_trip_participants (
        id TEXT PRIMARY KEY,
        group_trip_id TEXT NOT NULL REFERENCES group_trips(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member',
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(group_trip_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_group_participants_user ON group_trip_participants(user_id);
      CREATE INDEX IF NOT EXISTS idx_group_participants_trip ON group_trip_participants(group_trip_id);
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set<number>(
    (db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>).map(
      (row) => row.version,
    ),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec("BEGIN;");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version, name) VALUES (?, ?)").run(
        migration.version,
        migration.name,
      );
      db.exec("COMMIT;");
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }
}
