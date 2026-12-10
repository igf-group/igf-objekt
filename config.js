// Konfiguration Mängel-Freimeldung (Handy)
// SUPABASE_URL und SUPABASE_KEY (anon public key) nach dem Anlegen des Supabase-Projekts eintragen.
// Der anon key ist öffentlich vorgesehen; geschützt wird über Anmeldung + Zugriffsregeln (RLS).
window.FM_CONFIG = {
  SUPABASE_URL: "https://nsmpdpvlrgkmjjpxvwlw.supabase.co",
  SUPABASE_KEY: "sb_publishable_7t4LreFuSLby4nNzJe_kEQ_tArlNadD",
  // Nur Startwert/Notfall: Die App lädt die Objekte aus der Datenbank (Tabelle "projekte").
  projekte: [
    { nr: "21-063", name: "Ringstraße 2", ort: "Hörstel-Riesenbeck" },
    { nr: "21-052", name: "Ringstraße 4", ort: "Hörstel-Riesenbeck" },
    { nr: "23-001", name: "Ringstraße 10", ort: "Hörstel-Riesenbeck" }
  ],
  gewerke: ["Rohbau / Maurer", "Zimmerarbeiten", "Dach / Klempner", "Abdichtung Loggien / Laubengang", "Fenster / Außentüren", "Rollläden", "Putz", "Trockenbau", "Estrich", "Fliesen", "Maler", "Bodenbelag / Laminat", "Innentüren", "Elektro", "Heizung / Sanitär", "Lüftung", "Aufzug", "Schlosser / Geländer", "Außenanlagen / Pflaster", "Reinigung", "Sonstiges"]
};
