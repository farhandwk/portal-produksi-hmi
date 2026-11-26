import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { table_number, operator_id, leader_id, qc_id, part_id, qty, status } = body;

    const { data, error } = await supabase
      .from('hmi_production_logs')
      .insert([{ table_number, operator_id, leader_id, qc_id, part_id, qty, status }])
      .select()
      .single();

    if (error) throw error;

    await supabase
      .from('hmi_stations')
      .upsert(
        {
          table_number,
          operator_id,
          leader_id,
          qc_id,
          part_id,
          status: 'AKTIF',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'table_number' }
      );

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: 'Gagal mencatat lot produksi HMI' }, { status: 500 });
  }
}