import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function GET() {
  try {
    const [opRes, leaderRes, qcRes, partRes] = await Promise.all([
      supabase.from('master_operators').select('id, operator_name').eq('is_active', true).order('id'),
      supabase.from('master_leaders').select('id, leader_name').eq('is_active', true).order('id'),
      supabase.from('master_qc').select('id, qc_name').eq('is_active', true).order('id'),
      supabase.from('master_parts').select('id, part_name, part_type').order('part_name'),
    ]);

    if (opRes.error || leaderRes.error || qcRes.error || partRes.error) {
      throw new Error('Gagal memuat data master dari Supabase');
    }

    return NextResponse.json(
      {
        operators: opRes.data,
        leaders: leaderRes.data,
        qcs: qcRes.data,
        parts: partRes.data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/init:', error);
    return NextResponse.json({ error: 'Gagal inisialisasi data HMI' }, { status: 500 });
  }
}
