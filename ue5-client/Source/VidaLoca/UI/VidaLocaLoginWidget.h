#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "VidaLocaLoginWidget.generated.h"

UCLASS(Abstract)
class VIDALOCA_API UVidaLocaLoginWidget : public UUserWidget
{
	GENERATED_BODY()

public:
	virtual void NativeConstruct() override;
	virtual void NativeDestruct() override;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Auth")
	void SubmitEmailLogin(const FString& Email, const FString& Password);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Auth")
	void SubmitGuestLogin(const FString& DisplayName = TEXT(""));

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Auth")
	void SubmitAdultRegister(const FString& Email, const FString& Username, const FString& DisplayName, const FString& Password);

	UFUNCTION(BlueprintImplementableEvent, Category = "VidaLoca|Auth")
	void BP_OnAuthResult(bool bSuccess, const FString& ErrorMessage);

private:
	UFUNCTION()
	void HandleAuthCompleted(bool bSuccess, const FString& ErrorMessage);
};
