import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function positiveInteger(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const table_number = positiveInteger(body?.table_number);
    const operator_id = positiveInteger(body?.operator_id);
    const leader_id = positiveInteger(body?.leader_id);
    const qc_id = positiveInteger(body?.qc_id);
    const part_id = typeof body?.part_id === 'string' ? body.part_id : '';

    if (!table_number || !operator_id || !leader_id || !qc_id || !part_id) {
      return NextResponse.json(
        { error: 'Data sesi HMI tidak lengkap atau tidak valid' },
        { status: 400 }
      );
    }

    // Fungsi SQL mengunci row dan hanya mengaktifkan sesi jika hmi_mode = ON.
    const { data, error } = await supabase.rpc('set_hmi_active_session', {
      p_table_number: table_number,
      p_operator_id: operator_id,
      p_leader_id: leader_id,
      p_qc_id: qc_id,
      p_part_id: part_id,
    });

    if (error) {
      if (error.message.includes('HMI_OFF')) {
        return NextResponse.json(
          { error: 'HMI sedang OFF. Aktifkan HMI sebelum memilih material.' },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error('POST /api/hmi-status:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status meja HMI' },
      { status: 500 }
    );
  }
}
