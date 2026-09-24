# Build context: thư mục backend/  →  docker build -f src/ProfitBrain.Worker/Dockerfile .
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY src/ src/
RUN dotnet publish src/ProfitBrain.Worker/ProfitBrain.Worker.csproj -c Release -o /app

# -extra: có ICU + tzdata (bản chiseled thường chạy globalization-invariant, không parse được vi-VN)
FROM mcr.microsoft.com/dotnet/aspnet:9.0-noble-chiseled-extra
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
ENTRYPOINT ["dotnet", "ProfitBrain.Worker.dll"]
