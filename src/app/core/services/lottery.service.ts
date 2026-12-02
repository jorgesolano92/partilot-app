import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class LotteryService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  /** Obtener resultados de lotería con filtros (admite ?since para carga incremental) */
  getResults(since?: string | null): Observable<any[]> {
    let params = new HttpParams().set('months', '6');
    if (since) {
      params = params.set('since', since);
    }

    return this.http.get<any[]>(`${this.apiUrl}/lottery/results`, { params }).pipe(
      map((results: any[]) => {
        const conResultados = (results || []).filter((lottery: any) => lottery.result && lottery.result !== null);

        const seisMesesAtras = new Date();
        seisMesesAtras.setMonth(seisMesesAtras.getMonth() - 6);

        const filtradosPorFecha = conResultados.filter((lottery: any) => {
          if (!lottery.draw_date) return false;
          const fechaSorteo = new Date(lottery.draw_date);
          return fechaSorteo >= seisMesesAtras;
        });

        filtradosPorFecha.sort((a: any, b: any) => {
          const fechaA = new Date(a.draw_date).getTime();
          const fechaB = new Date(b.draw_date).getTime();
          return fechaB - fechaA;
        });

        return filtradosPorFecha;
      })
    );
  }
}
