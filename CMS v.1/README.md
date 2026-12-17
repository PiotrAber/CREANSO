# Creanso CMS v.1

[Otwórz panel](https://piotraber.github.io/CREANSO/CMS%20v.1/)

## Korzystanie z aplikacji

1. W **Ustawieniach** administrator dodaje konta, kategorie i koszty działów. Wyłączenie konta kończy jego sesje. Każdy użytkownik może zmienić własne hasło w menu konta.
2. **Klienci** zawierają kartotekę kontaktową i rozliczeniową. Wybierz firmę, aby uzupełnić dane, dodać temat albo wyświetlić jej raport. Wyszukiwarka obejmuje też NIP, osobę kontaktową, telefon i adresy e-mail.
3. **Tematy** obejmują pozycje rozliczeniowe, darmowe i estymacje. Po rozliczeniu estymacji zmień jej typ w istniejącym wpisie. Dodanie drugiego wpisu podwoiłoby kwotę.
4. **Pulpit** sumuje rozliczenia i estymacje, pokazuje koszty oraz różnicę. Darmowe tematy mają zerową kwotę i własny licznik. Po zalogowaniu i odświeżeniu strony panel otwiera cały 2027 rok. Ręcznie wybrany zakres dat obowiązuje we wszystkich zakładkach do ponownego wczytania strony. Wpisy miesięczne z importu mają datę pierwszego dnia miesiąca.
5. W **Raportach** wybierz miesiąc, kwartał, rok lub własny zakres włącznie z datą końcową. Po ustawieniu filtrów wybierz **Pobierz CSV** albo **Drukuj / PDF** i zapis do PDF w dialogu przeglądarki. Koszty są przypisane do kategorii. Przy filtrze klienta lub typu CMS pomija koszty i wynik. Eksport pomija kontakty, pola fakturowe i notatki wewnętrzne.

### Zmiana okresu i logo klienta

Strzałki obok daty przechodzą do sąsiedniego miesiąca, kwartału lub roku. Zakresy złożone z pełnych miesięcy przesuwają się o tyle samo miesięcy. Dla pozostałych zakresów zachowana jest liczba dni.

Kliknij ikonę na karcie klienta lub wybierz **Edytuj kartotekę**. W sekcji **Logo i kolor** wybierz plik graficzny do 8 MB (PNG, JPG, WebP, GIF lub SVG) albo wklej bezpośredni adres HTTPS do obrazu. Plik zostanie zapisany jako miniatura w bazie CMS. Obraz z linku jest pobierany przez przeglądarkę z serwera wskazanego w adresie. Jeśli obraz się nie wczyta, pojawią się inicjały. Wybrany kolor określa tło inicjałów albo obwódkę logo. **Auto** przywraca domyślną kolorystykę.

### Pisownia nazw użytkowników

Podczas tworzenia konta wpisz login z docelową wielkością liter. CMS zachowa ją w panelu, przy tematach i notatkach oraz w raportach. Przy logowaniu wielkość liter nie ma znaczenia. Starsze konta początkowo wyświetlają się z wielką pierwszą literą. Administrator może poprawić pisownię ikoną ołówka w sekcji **Ustawienia → Użytkownicy**. Zmiana obejmuje również wcześniejsze wpisy, zachowuje hasło i przypisanie autorów.

### Terminy i archiwum klientów

Nowy klient ma domyślnie 14 dni na płatność. Możesz wpisać własny termin. Po wyczyszczeniu pola i zapisaniu wraca 14 dni. W kartotekach bez zapisanego terminu oznaczenie „domyślnie” wskazuje wartość podpowiadaną przez CMS. Kolumnę **Termin płatności** można sortować.

Administrator znajdzie na karcie klienta **Przenieś do archiwum** i **Usuń klienta**. Archiwizacja usuwa klienta z aktywnej listy i wyboru przy dodawaniu nowych tematów. Dotychczasowe wpisy nadal są dostępne w raportach i na pulpicie. Aby wznowić pracę, w zakładce **Klienci** wybierz **Archiwum**, otwórz kartotekę i kliknij **Przywróć klienta**.

Trwałe usunięcie wymaga potwierdzenia nazwą klienta. Obejmuje wszystkie jego tematy i powiązane notatki ze wszystkich okresów. Zmienia sumy w raportach, zachowuje koszty przypisane kategoriom.

### Notatki do tematów

Pierwszą notatkę możesz wpisać przy dodawaniu tematu. Kliknij ikonę w kolumnie **Notatki** przy konkretnej pozycji w zakładce **Tematy** lub na karcie klienta, aby dodać kolejną albo edytować istniejącą. Licznik pokazuje liczbę notatek przypisanych do tego wpisu. Wyszukiwarka obejmuje treść notatek.

Zalogowane osoby mogą czytać i edytować notatki zespołu. Aplikacja wyświetla autora i datę, a po zmianach także ostatniego redaktora i czas edycji. Samą notatkę może usunąć autor lub administrator. Usunięcie tematu usuwa przypisane mu notatki. Notatki nie trafiają do CSV ani do wydruku.

### Sortowanie i porównanie miesięcy

Kliknij nazwę kolumny, żeby posortować wiersze. Drugie kliknięcie odwraca kolejność. Na mniejszych ekranach lista **Sortuj wg** uwzględnia również schowane kolumny. Brakujące wartości trafiają na koniec.

W widoku **Miesiąc po miesiącu** każdy klient ma osobny wiersz. Kolumny pokazują kolejne miesiące wybranego okresu i sumę. Na pulpicie oraz w kartotece możesz wybrać kategorię i porównać przychody, pozycje rozliczeniowe, estymacje lub liczby tematów. Kreska oznacza brak wpisów. Filtry i wyszukiwanie wpływają na sumy na dole tabeli.

W zakładce **Tematy** ten sam przełącznik grupuje wpisy według miesiąca z podsumowaniem. W **Raportach** dodaje rozbicie miesięczne klientów i kategorii także do CSV i wydruku. Pliki zachowują standardową kolejność raportu.

Wszystkie aktywne konta mają dostęp do wspólnej kartoteki i finansów, w tym kosztów oraz raportów. Mogą tworzyć i edytować tematy i kartoteki. Użytkownik może usunąć własny temat, administrator także tematy innych osób.

## Architektura

GitHub Pages udostępnia wejście przez `index.html`. Przekierowanie otwiera aplikację i API we wspólnej domenie Sites. Wdrożenie serwera jest oddzielne od aktualizacji kodu na GitHubie. Dane są w bazie D1 z wiązaniem `DB`. Do repozytorium nie należy dodawać danych klientów, wyeksportowanych raportów, plików środowiskowych ani lokalnej bazy.

- React, TypeScript, Vite i Vinext. Funkcja serwerowa w `app/api/cms/route.ts`.
- Migracje D1 w `drizzle/`, definicje tabel w `db/schema.ts`. Wartości pieniężne są zapisywane jako całkowita liczba groszy.
- Pierwsze logowanie administratora wymaga sekretu serwera `BOSS_HASH` w formacie `hex(sól).hex(skrót)`. Losowa sól ma 16 bajtów. PBKDF2-SHA256 używa 100000 iteracji i 32 bajtów wyjścia. Po inicjalizacji obowiązuje skrót w bazie.
- Losowy identyfikator sesji jest przekazywany w cookie HttpOnly. Serwer odrzuca modyfikacje spoza własnej domeny, ogranicza liczbę prób logowania i sprawdza uprawnienia. Sesja wygasa po 12 godzinach.
- Import początkowy jest dostępny wyłącznie dla administratora i wymaga pustej bazy klientów, tematów i kosztów. Źródło importu pozostaje poza repozytorium.

## Praca lokalna

Wymagany jest Node.js 24 i npm. W osobnym środowisku testowym ustaw własny sekret BOSS_HASH dla lokalnego Workera. Użyj osobnej bazy. Po instalacji i zbudowaniu aplikacji zastosuj każdą brakującą migrację tylko raz w kolejności numerów.

```sh
npm run install:ci
npm test
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_gigantic_the_captain.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_entry_notes.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_client_archive.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_user_spelling.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_client_icons.sql
npm start
```

Po zmianie schematu wygeneruj kolejną migrację przez `npm run db:generate`. Pliki poprzednich migracji pozostają bez zmian.
