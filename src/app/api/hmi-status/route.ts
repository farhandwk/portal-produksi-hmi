import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { table_number, operator_id, leader_id, qc_id, part_id, status } = body;

    const { data, error } = await supabase
      .from('hmi_stations')
      .upsert(
        {
          table_number,
          operator_id,
          leader_id,
          qc_id,
          part_id,
          status: status || 'AKTIF',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'table_number' }
      )
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Gagal memperbarui status meja HMI' }, { status: 500 });
  }
}