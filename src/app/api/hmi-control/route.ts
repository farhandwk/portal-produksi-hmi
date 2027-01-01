import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function parseTableNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

// GET dipanggil ESP32 saat boot untuk membaca status ON/OFF yang tersimpan.
// Jika meja belum pernah tercatat, buat status awal ON + NONAKTIF.
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const tableNumber = parseTableNumber(url.searchParams.get('table_number'));

    if (!tableNumber) {
      return NextResponse.json(
        { error: 'table_number tidak valid' },
        { status: 400 }
      );
    }

    const { data: existing, error: readError } = await supabase
      .from('hmi_stations')
      .select('table_number, hmi_mode, status, operator_id, leader_id, qc_id, part_id, last_seen_at, updated_at')
      .eq('table_number', tableNumber)
      .maybeSingle();

    if (readError) throw readError;

    if (existing) {
      // Catat bahwa perangkat berhasil menghubungi server, tanpa mengubah mode.
      const { data, error } = await supabase
        .from('hmi_stations')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('table_number', tableNumber)
        .select('table_number, hmi_mode, status, operator_id, leader_id, qc_id, part_id, last_seen_at, updated_at')
        .single();

      if (error) throw error;
      return NextResponse.json(data, { status: 200 });
    }

    const now = new Date().toISOString();
    const { data: created, error: createError } = await supabase
      .from('hmi_stations')
      .insert({
        table_number: tableNumber,
        hmi_mode: 'ON',
        status: 'NONAKTIF',
        operator_id: null,
        leader_id: null,
        qc_id: null,
        part_id: null,
        last_seen_at: now,
        updated_at: now,
      })
      .select('table_number, hmi_mode, status, operator_id, leader_id, qc_id, part_id, last_seen_at, updated_at')
      .single();

    if (createError) {
      // Jika ada request boot ganda dan request lain lebih dahulu membuat baris,
      // ambil baris yang sudah ada tanpa menimpanya.
      if (createError.code === '23505') {
        const { data: raced, error: racedError } = await supabase
          .from('hmi_stations')
          .select('table_number, hmi_mode, status, operator_id, leader_id, qc_id, part_id, last_seen_at, updated_at')
          .eq('table_number', tableNumber)
          .single();
        if (racedError) throw racedError;
        return NextResponse.json(raced, { status: 200 });
      }
      throw createError;
    }

    return NextResponse.json(created, { status: 200 });
  } catch (error) {
    console.error('GET /api/hmi-control:', error);
    return NextResponse.json(
      { error: 'Gagal membaca status HMI' },
      { status: 500 }
    );
  }
}

// POST ON/OFF selalu mengosongkan referensi sesi produksi.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const tableNumber = parseTableNumber(body?.table_number);
    const mode = typeof body?.mode === 'string' ? body.mode.toUpperCase() : '';

    if (!tableNumber || !['ON', 'OFF'].includes(mode)) {
      return NextResponse.json(
        { error: 'table_number atau mode tidak valid. Mode harus ON/OFF.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('hmi_stations')
      .upsert(
        {
          table_number: tableNumber,
          hmi_mode: mode,
          status: 'NONAKTIF',
          operator_id: null,
          leader_id: null,
          qc_id: null,
          part_id: null,
          last_seen_at: now,
          updated_at: now,
        },
        { onConflict: 'table_number' }
      )
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error('POST /api/hmi-control:', error);
    return NextResponse.json(
      { error: 'Gagal mengubah mode HMI' },
      { status: 500 }
    );
  }
}
