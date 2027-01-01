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
    const qty = positiveInteger(body?.qty);
    const status = typeof body?.status === 'string' ? body.status : 'OK';

    if (!table_number || !operator_id || !leader_id || !qc_id || !part_id || !qty) {
      return NextResponse.json(
        { error: 'Data log produksi tidak lengkap atau tidak valid' },
        { status: 400 }
      );
    }

    // RPC melakukan lock FOR UPDATE, validasi mode + sesi aktif,
    // dan INSERT log dalam satu transaksi database.
    const { data, error } = await supabase.rpc('record_hmi_production_log', {
      p_table_number: table_number,
      p_operator_id: operator_id,
      p_leader_id: leader_id,
      p_qc_id: qc_id,
      p_part_id: part_id,
      p_qty: qty,
      p_status: status,
    });

    if (error) {
      if (
        error.message.includes('HMI_OFF') ||
        error.message.includes('HMI_SESSION_MISMATCH') ||
        error.message.includes('HMI_SESSION_NOT_ACTIVE')
      ) {
        return NextResponse.json(
          { error: 'Log ditolak: HMI OFF atau sesi produksi sudah berubah.' },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error('POST /api/lot:', error);
    return NextResponse.json(
      { error: 'Gagal mencatat lot produksi HMI' },
      { status: 500 }
    );
  }
}
